# Architecture

```text
Browser
  │  HTTPS
  ▼
Go backend :8788
  ├── /api/*        REST + CSRF + HttpOnly session
  ├── /api/ws/*     PTY, LSP, task, DAP, browser-session proxies
  └── /*            React SPA served from frontend/dist
        │
        ├── MongoDB   users/sessions/workspaces/tasks/audit
        └── filesystem
             ├── workspaces/<id>   source, owned by workspace Unix UID
             └── homes/<id>        caches, chrome profiles, temp
```

Workspace processes (terminal, gopls, tsserver, Go/pnpm tasks, Delve, js-debug, Chromium) run under a dedicated non-root Unix UID. The API is the only process that runs as the backend service user.

Browser sessions are started by the backend (`--remote-debugging-port=0`), then js-debug attaches over CDP. The Go backend reloads the page after breakpoints are installed.

## Production image

`deploy/backend.Dockerfile` builds the React SPA in a Node stage and copies `dist` into `/opt/goland/web`. The Go binary serves both API and SPA on port 8788; it does not embed the assets in the binary. Compose publishes it as `GOLAND_PORT` (default 8080).

## Runtime limits

The API bounds long-lived workspace processes so one tab or user cannot exhaust the
host. Defaults are 8 terminals, 4 language-server sockets, 4 concurrent tasks, 4 debug
sessions, 2 browser sessions and 16 plugin hosts per workspace. Tune them with
`GOLAND_MAX_TERMINALS`, `GOLAND_MAX_LSP`, `GOLAND_MAX_TASKS`, `GOLAND_MAX_DEBUG`,
`GOLAND_MAX_BROWSERS`; zero disables a limit. Plugin hosts are additionally capped
globally at 128 and evicted after `GOLAND_PLUGIN_IDLE_TIMEOUT` (default 30m).
Limit violations return HTTP 429 for WebSocket/REST startup requests and are logged
through the normal API audit/access log. On Linux hosts with a writable cgroup v2
hierarchy, set `GOLAND_CGROUP_ROOT` and the `GOLAND_WORKSPACE_*` variables to apply
memory, PID and CPU limits to every workspace process group. Set
`GOLAND_WORKSPACE_NETWORK=isolated` to install an iptables owner rule per workspace
UID; loopback remains available for LSP/DAP/debug sockets, while non-loopback egress
is rejected. This mode requires `GOLAND_ISOLATION=user` and is intentionally not
the default because it blocks package downloads and external database plugins.

## Window management

The IDE shell is driven by a pure layout model in `frontend/src/lib/layout.ts` and the
`useIdeLayout` hook:

- `rows: string[][]` describes editor groups as rows of group ids (at most four groups,
  so splits can form a 2x2 grid). Each group stores tab paths and its own active path;
  open tab content remains in a single `tabs` array in `IDE.tsx`.
- Panel state stores the sidebar width/visibility/view and the bottom dock
  height/visibility/maximized flag/view. Widths and heights are clamped on read, on
  write and on window resize.
- Layout state is persisted to `localStorage` keyed by `goland.layout.<userId>.<workspaceId>`
  and validated by `sanitizeLayout`; corrupt JSON, unknown fields, duplicate paths and
  out-of-range sizes fall back to defaults or are clamped.
- After a reload the layout is restored first, then the tab paths assigned to each group
  are reopened through the files API; paths that no longer exist are dropped.

No backend endpoint or MongoDB schema is involved. `ResizeDivider`, `BottomPanel` and
`EditorGroups` split the UI into testable components, and `IDE.tsx` keeps the existing
tabs, LSP, PTY, task, Git and debug flows intact.

## Plugin system

```text
Admin upload/path ──► internal/plugins.Installer ──► <data>/plugins/<id>/<version>/
                                                   └► Mongo plugins + workspacePlugins
Workspace owner ──► enable/config ──► HostManager ──► plugin process (workspace UID)
                                                     │  JSON-RPC 2.0 over stdio
Frontend ──► /api/workspaces/{id}/plugins             │  commands, hooks, ui/* notifications
         └─► /api/ws/workspaces/{id}/plugins          │
         └─► .../plugins/{plugin}/lsp/{server} ───────┘  stdio LSP/DAP framing
```

### Manifest and validation

`internal/plugins/manifest.go` defines `pluginApiVersion: 1`: id, name, semver version,
executable, and contributions (commands, panels, status, settings, hooks, editorActions,
languages, debuggers). Parsing rejects unknown fields, oversized manifests, duplicate ids,
commands outside the plugin-id namespace, invalid form fields, unknown command references
and unsafe server paths. `ValidatePackage` additionally resolves every executable inside the
installed directory and rejects symlink escapes.

### Installation and storage

`internal/plugins/install.go` accepts a local directory or zip. Extraction rejects absolute
paths, `..`, backslashes, symlinks, duplicate entries, excessive depth, more than 2000 files
and more than 64 MiB. Packages are staged and renamed into `plugins/<id>/<version>/`.
`internal/store/plugins.go` persists installed packages and per-workspace enable/config
records (`plugins` and `workspacePlugins` collections, unique per workspace+plugin).
Each package has a deterministic SHA-256 over its paths, permission bits and bytes; the
host start path re-hashes the package and refuses a directory that changed after install.
An optional Ed25519 signature (`package.sig`, excluded from the hash) is verified at
installation when `GOLAND_PLUGIN_PUBLIC_KEY` is set.

### Host process and protocol

`internal/plugins/host.go` starts the manifest executable as the workspace UID with the
workspace root as cwd and the identity environment (`HOME`, `TMPDIR`, caches). Messages are
newline-delimited JSON-RPC 2.0; `initialize` receives workspace id, root and merged config;
`health` must return `ok`. Requests have timeouts, output is capped, and crashes fail pending
calls and surface a `crashed` event. `HostManager` keeps one host per workspace/plugin,
restarts crashed hosts lazily, evicts hosts idle for 30 minutes, and stops process groups on
disable, uninstall, reinstall, workspace delete or shutdown. Reinstalling a plugin stops the
old host and proxied LSP/DAP workers before the new package becomes active, so a running
host never executes files from a replaced package directory.

Plugin notifications (`command/output`, `ui/status`, `ui/panel`, `ui/notify`, `log`) fan out
through `pluginEventHub` to `/api/ws/workspaces/{id}/plugins`. The API registers long-lived
terminal, LSP and task processes in a workspace-scoped registry as well as plugin hosts,
proxied LSP/DAP workers, debug adapters and browser sessions. `Server.Shutdown` and workspace
deletion stop the registry; child process groups also receive a parent-death signal. Command execution is an
authenticated `POST /plugins/{plugin}/commands/{command}` and can be cancelled with
`POST /plugins/{plugin}/cancel`.

### Hooks

`internal/server/plugins_hooks.go` runs `onOpen` before returning file content, `onSave`
before writing (chained content transforms), `preCommit` before Git commits, and `postPull`
after a successful fast-forward. Each call is audited with plugin, hook, path and duration.
Plugin errors follow the manifest `failure` policy (`open` skips, `closed` blocks).

### Frontend modules

Plugins may declare `contributes.frontends`, `contributes.viewers` or a
`contributes.sourceControl` entry whose `entry` is a `.js`/`.mjs` ES module. The host imports
the module with native `import()`, expects a default-exported custom element class, defines it,
and mounts it with an `api` property. Viewers receive the file path/name, an authenticated raw
URL, binary read/write helpers and notifications; source control panels receive workspace
metadata, file-open and workspace-refresh callbacks. The API exposes
workspace metadata, theme/language, command execution, cancellation, notifications, file opening
and a `configure()` action that opens the plugin settings panel. Plugins should use Shadow DOM
for style isolation. This is native page code, not an iframe; only administrator-installed
plugins can contribute it, and they are trusted with the user's page privileges.

First-party plugins share the host-served `/plugin-ui.js` kit: theme-aware tokens, form and
action primitives, a streaming output console, keyboard shortcuts, error banners and persisted
inputs. The kit is loaded from the same origin as the SPA and is not bundled into each plugin,
so the host can improve the console design without repackaging every plugin. Plugin views are
widened automatically when opened and remain responsive down to the mobile overlay width.

### Commands, menus and keybindings

The IDE has a single command registry assembled from built-in palette actions and every enabled
plugin command. `useCommandSystem` resolves default shortcuts, plugin `contributes.keybindings`
entries and per-user overrides, detects conflicts, and dispatches global keydown events through
the same command objects used by the command palette. Built-in defaults cover save, terminal,
sidebar, explorer/search/outline/Git, testing, debugging, breakpoints, rename, split, reset and
the command palette.

The command center is a dedicated configuration window opened from the Help menu, the account
menu or `Mod+Alt+K`. It has three sections:

- **Commands** — search all built-in/plugin commands, inspect ids, sources, categories and
  current shortcuts, and run a command directly.
- **Keybindings** — record a new shortcut, unbind with Backspace/Delete, see conflict warnings
  and defaults, reset one or all bindings.
- **Menus** — toggle menu entries and reorder them. Preferences are persisted per user.

Plugins can contribute `menus` entries (`{ id, label, items: [{ command, label?, group? }] }`)
and `keybindings` (`{ command, key }`). Unknown menu ids create a plugin menu; plugin commands
that are not placed explicitly are grouped under **Tools**. The manifest validator checks that
all menu/keybinding commands exist, enforces limits and rejects duplicate menu/keybinding ids.
Command/menu/shortcut preferences are stored in browser localStorage per user and never grant
additional backend permissions.

### Editor, language and debugger integration

The frontend `usePlugins` hook loads workspace plugin state, subscribes to events and maps
commands/panels/status/settings into the existing IDE. `usePluginContributions` builds
palette commands and editor actions. `PluginPanel`, `PluginSettingsSection` and
`PluginStatusBar` render only predefined field types (text, textarea, number, boolean,
select) from the manifest. `LSPClient` and `DAPClient` accept a plugin-provided websocket
URL, so plugin languages and debugger kinds reuse the existing diagnostics, completion,
breakpoint, stack and variable code. Plugin languages take precedence over built-in Go/TS
fallbacks when an enabled plugin matches the extension. Plugin DAP `launch` maps extend the
generic launch configuration (for example Delve's `mode` and `buildFlags`).

`contributes.runs` registers named run targets. The Run menu and command palette dispatch
them through the owning plugin command with static inputs and the active file path, while the
Output panel receives a start/finish transcript. Stateful plugin consoles remain the place for
interactive or streaming work.

### File associations and viewers

`fileAssociations.ts` resolves a path through user overrides (`.svg`, `Dockerfile`, …),
then falls back to image/PDF/hex extension groups and finally the code editor. The Command
Center exposes a Files tab for adding, changing and removing rules and hidden-file glob
patterns; preferences are stored per user in the backend preference store with localStorage
fallback. Image/PDF/hex tabs are opened as lightweight tabs without loading bytes through the
text API. Viewer plugins contribute `contributes.viewers` entries with `kind` (`image`, `pdf`
or `hex`) and optional extensions; the host renders the matching Web Component full-bleed.
Binary files use `GET/PUT /api/workspaces/{id}/binary` with ETag conflict checks for editing.
`GET /api/workspaces/{id}/raw?path=…` streams read-only files with
workspace isolation and range support; PDF responses allow same-origin framing while all other
responses retain the normal deny-by-default CSP.

The IDE keeps the active file path in the URL hash (`#/<workspace>?file=<path>`). A reload or
shared link restores the workspace and opens that file, while tab/layout persistence remains
in localStorage.

### Security boundary

Plugins are trusted code running as the workspace Unix user. The host controls UID, cwd,
environment, timeouts, output, process cleanup and audit, but does not provide a capability
sandbox or network namespace. Installation is admin-only; enablement requires workspace
ownership; cross-tenant requests return 404. See [security.md](security.md#plugins).

## Persistence

- MongoDB volume: users, sessions, workspace metadata, task history, audit.
- Goland data volume: source workspaces, per-workspace homes, encryption key.
- Source code never lives in MongoDB.
