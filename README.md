# Goland Web IDE

A self-hosted web IDE focused on **Go** and **TypeScript**. It combines a React + CodeMirror 6 frontend, a Go API, MongoDB metadata storage, per-workspace Linux user isolation, LSP, PTY terminals, task running, Git and DAP debugging.

## Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser — trusted, same-origin UI"]
        SPA["React IDE<br/>CodeMirror 6, panels, command center"]
        Native["Native plugin surfaces<br/>Web Components: consoles, viewers, source control"]
        Sockets["WebSocket clients<br/>PTY · LSP · DAP · tasks · plugin events"]
    end

    subgraph Server["Go API — single binary"]
        HTTP["chi HTTP server<br/>REST API · SPA assets · same-origin plugin assets"]
        Auth["Sessions · CSRF · RBAC<br/>TOTP MFA · OIDC · PAT / MCP"]
        Services["File and Git services<br/>atomic writes · ETags · search"]
        PluginMgr["Plugin manager<br/>install · enable · config · lifecycle"]
        Workers["Process workers<br/>PTY · LSP · DAP · task runner"]
    end

    subgraph Runtime["Workspace runtime — unprivileged Unix UID"]
        PluginProc["Plugin host processes<br/>JSON-RPC 2.0 over stdio"]
        FS[("Workspace roots<br/>files, drafts, Git repos")]
        Tools["CLI and language tools<br/>gopls · tsserver · dlv · git<br/>docker · redis-cli · mongosh · mysql"]
    end

    Mongo[("MongoDB<br/>users · sessions · workspaces<br/>plugins · preferences · audit")]

    SPA --> HTTP
    Native --> HTTP
    Sockets --> HTTP
    HTTP --> Auth
    HTTP --> Services
    HTTP --> PluginMgr
    HTTP --> Workers
    Auth --> Mongo
    Services --> Mongo
    Services --> FS
    PluginMgr --> Mongo
    PluginMgr -.->|spawn / stop| PluginProc
    Workers --> FS
    Workers --> Tools
    PluginProc --> FS
    PluginProc --> Tools
    PluginProc -.->|status · panels · output| Sockets
```

The API is the only process with privileged access to MongoDB and workspace roots. Every
pty, language server, debug adapter, task and plugin host runs as the workspace's dedicated
Unix user. Plugin frontends are served by the same origin but are admin-installed and
workspace-enabled; declarative panels/forms render without executing plugin code, while
native frontends run as trusted Web Components with Shadow DOM.

## Status

Implemented:

- Multi-user admin-created accounts, HttpOnly sessions, CSRF, RBAC, TOTP MFA with forced enrollment, and optional OIDC single sign-on.
- Local-directory workspaces and Git HTTPS clones.
- Per-workspace unprivileged Unix UID; terminal, LSP, task and debug processes run as that UID.
- File tree with drag-and-drop moves, right-click actions and configurable hidden-file glob patterns, CodeMirror tabs, editing/saving, conflict detection, filename/content search and workspace replace.
- Syntax highlighting for the 50 most common languages, matched by extension or filename and loaded on demand, so grammars stay out of the initial bundle.
- Autosaved drafts restore unsaved tabs after a reload or browser crash, with disk-conflict warnings on save.
- Window management: draggable sidebar/bottom-panel splitters, collapsible and maximizable panels, up to four editor groups with tabs dragged between groups, per-user/workspace layout persistence, and a touch-friendly narrow-screen layout with overlay panels.
- Plugin system: admin-installed packages, a dedicated plugins panel for per-workspace enable/config, JSON-RPC plugin hosts, declarative panels/status/settings, file/Git hooks, editor actions, plugin menus and keybindings, plugin-provided run targets, file viewers, source control providers, LSP/DAP servers, and native ES-module frontends rendered as Web Components with Shadow DOM. The optional Agent plugin embeds the vendored `agent/` runtime.
- Command center: a dedicated configuration window for searching/running commands, rebinding shortcuts with conflict detection, and showing/reordering menu entries. Plugin contributions participate automatically.
- Pluginized Go/TypeScript LSP (gopls, typescript-language-server) and Delve DAP, plus built-in fallbacks: diagnostics, completion, hover, go-to-definition, find-references, go-to-implementation, formatting, rename, code actions and Go debugging.
- Optional cgroup v2 workspace limits: `GOLAND_WORKSPACE_MEMORY_MB`, `GOLAND_WORKSPACE_PIDS` and `GOLAND_WORKSPACE_CPU_PERCENT` attach terminals, LSP/DAP, tasks and plugin hosts to a per-workspace cgroup.
- Optional strict network policy: `GOLAND_WORKSPACE_NETWORK=isolated` blocks non-loopback egress for workspace UIDs with an iptables owner rule. Host mode remains the default for package downloads and external database plugins.
- Graceful runtime cleanup: backend shutdown and workspace deletion stop terminals, task runners, plugin hosts, plugin LSP/DAP workers, debug adapters, browser sessions and workspace Unix identities; child processes receive a parent-death signal. Long-lived processes are bounded per workspace by default (8 terminals, 4 language servers, 4 tasks, 4 debug sessions, 2 browser sessions, 16 plugin hosts); the limits are configurable through `GOLAND_MAX_*` environment variables.
- File associations: code files open in CodeMirror; image, PDF and binary files route to installed viewer plugins (Image Viewer, PDF Editor with page bookmarks, Hex Editor with byte saving). The Command Center can add per-extension or filename rules and hidden-file glob patterns.
- URL routing: the active workspace and file path are kept in the URL, so reloading or sharing a link restores the file.
- xterm.js PTY terminal, Go/pnpm tasks with streamed output, and a Go/Vitest test explorer with per-test run results.
- Delve DAP for Go and js-debug DAP for Node/TypeScript: clickable gutter breakpoints, call stack, variables.
- Browser CDP attach, source maps, breakpoints, call stack, variables and session cleanup.
- Git status/diff/stage/commit/branches/checkout/fast-forward pull/push, side-by-side diffs, hunk staging and conflict resolution.
- AES-256-GCM encrypted Git tokens.
- Personal access tokens with scoped permissions and a stateless MCP endpoint for external agents.
- Docker Compose production stack definitions.
- Docker plugin (`plugins/docker`): container/image inspection, Compose actions, logs, builds, status and a Web Component console.
- Redis, MySQL and MongoDB plugins (`plugins/redis`, `plugins/mysql`, `plugins/mongodb`): connection-aware consoles for key scanning/commands, SQL queries and mongosh evaluation, with status and settings.
- Viewer plugins (`plugins/image-viewer`, `plugins/pdf-editor`, `plugins/hex-editor`) plus Go/TypeScript LSP and Delve DAP plugins; all participate in the same contribution model.
- mise plugin (`plugins/mise`): task/tool discovery, installation and run targets.
- Ten languages (including RTL), light/dark themes and a focused settings dialog.
- Go and Vitest coverage gates, ESLint/typecheck, source file limit and GitHub Actions CI.

Verification status:

- Go tests: `go test ./...` passes with the coverage gate enforced by CI; `go vet` and `gofmt` clean.
- Frontend: ESLint, typecheck and 246 Vitest tests pass.
- Playwright is configured to run the full suite in the GitHub Actions `E2E` workflow and upload reports, traces, screenshots and logs. Local Playwright runs are optional because the browser debug suite is resource-heavy.
- Repeat the Compose cold-start check after infrastructure changes.

## Layout and shortcuts

The IDE layout is stored in `localStorage` under `goland.layout.<userId>.<workspaceId>`,
so two users or two workspaces never share panel sizes or editor groups. Corrupt or
out-of-range data falls back to the default layout.

| Action | Shortcut |
| --- | --- |
| Toggle sidebar | `⌘/Ctrl+B` or click the active activity-bar icon |
| Toggle terminal dock | `⌘/Ctrl+Backtick` |
| Split editor right | `⌘/Ctrl+\` |
| Split editor down | `⌘/Ctrl+Shift+\` |
| Close active editor group | `⌘/Ctrl+Alt+\` |
| Reset layout | `⌘/Ctrl+Alt+0` or the command palette |

Splitters support pointer dragging, arrow keys, and double-click to reset. Drag a tab
onto another editor group to move it; a file never appears in two groups at once.
Below 900px viewport width the IDE renders only the active group and disables splitting.

## Plugins

Plugins are local packages (`manifest.json` plus optional executables under `bin/` and
Web Components under `web/`) installed by an administrator from a server directory or a zip
upload. Workspace owners enable them per workspace and edit the declarative settings form.
Declarative commands, panels, status and forms never execute plugin JavaScript; native
frontends, viewers and source-control panels do, after an administrator installs and a
workspace enables them.

- Plugin processes run as the workspace Unix UID with the workspace as cwd and isolated
  `HOME`/`TMPDIR`, JSON-RPC 2.0 over stdio, per-call timeouts, output caps and process-group
  cleanup. Idle hosts are evicted after 30 minutes; reinstalling a plugin stops old hosts and
  proxied LSP/DAP workers before the new package becomes active. Package SHA-256 is
  recorded at installation and checked before a host starts. Set
  `GOLAND_PLUGIN_PUBLIC_KEY` to require an Ed25519 `package.sig`; sign packages
  with `cd backend && go run ./cmd/plugin-sign -dir ../plugins/demo -key <key-file>`. They are trusted code for
  that workspace (no capability sandbox or network isolation); see
  [the security model](docs/security.md).
- Hooks: `onOpen`, `onSave` (content transform or block), `preCommit` (block), `postPull`
  (advisory). Hook commands receive JSON and never pass through a shell.
- Languages and debuggers: a plugin can provide stdio LSP/DAP servers. The host proxies
  frames over `/api/ws/workspaces/<id>/plugins/<plugin>/lsp/<server>` and
  `/api/ws/workspaces/<id>/plugins/<plugin>/debug/<kind>`.
- Native frontends: `contributes.frontends`, `contributes.viewers`, `contributes.sourceControl`
  and `contributes.runs` are served by the host as ES-module Web Components. Viewers receive
  authenticated raw/binary file actions; source control and consoles receive workspace and
  file-open callbacks. Declarative panels, status and settings do not execute plugin code.

### Plugin lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant Admin
    participant Browser
    participant API as Go API
    participant Manager as HostManager
    participant Host as Plugin host process
    participant Workspace as Workspace filesystem

    Admin->>API: POST /api/admin/plugins (zip or directory)
    API->>Manager: validate manifest + install package
    Browser->>API: PUT /workspaces/:id/plugins/:plugin (enabled + config)
    API->>Manager: Ensure(workspace, plugin, config)
    Manager->>Host: spawn as workspace UID; initialize
    Browser->>API: GET /plugins/:plugin/frontend/*.js
    Browser->>API: POST /plugins/:plugin/commands/:command
    API->>Host: command/execute (JSON-RPC)
    Host->>Workspace: invoke tool / read / write
    Host-->>API: output + ui notifications
    API-->>Browser: JSON result + WebSocket events
    Browser->>API: PUT /workspaces/:id/plugins/:plugin (disable)
    API->>Manager: Stop
    Manager->>Host: graceful shutdown / process-group kill
```

- Example: [`plugins/demo`](plugins/demo) covers commands, panels,
  status, settings, save formatting and pre-commit hooks. Build and package it with:

```bash
cd plugins/demo
go build -trimpath -o bin/demo .
../../scripts/package-plugin.sh . demo.zip
```

See [docs/architecture.md](docs/architecture.md#plugin-system) for the protocol and
[docs/operations.md](docs/operations.md#plugins) for install and troubleshooting.

## Toolchain

Tool versions are pinned in `.mise.toml`:

```bash
mise install
mise run install
```

Install local language/debug tools:

```bash
mise run tools
```

## Development

```bash
mise run db:start
mise run dev
```

- UI and API: <http://127.0.0.1:8788>
- MongoDB: `127.0.0.1:27019`

`mise run dev` builds `frontend/dist` and lets the Go backend serve both the SPA and `/api`.

Default development administrator:

```text
admin@goland.local / admin123456
```

Change it in production.

## Production (Docker Compose)

```bash
cp deploy/.env.example deploy/.env
# edit deploy/.env
GOLAND_PORT=8080 docker compose -f deploy/compose.yml up -d --build
```

Open <http://localhost:8080>. The Go backend hosts both `/api` and the SPA. If 8080 is occupied, set another port, e.g. `GOLAND_PORT=18080`.

The Compose stack runs MongoDB and the Go backend. The Go backend serves the compiled SPA itself (no separate frontend container). The backend runs as root **only** to provision workspace users and drop privileges for all workspace processes. Source files live in the `goland-data` volume; MongoDB holds metadata only.

## Security model

- Every workspace gets an independent unprivileged Linux user and a `0700` workspace directory.
- Workspace processes (terminal, LSP, tasks, debug adapters) run under that user.
- API access is scoped by `ownerId`; cross-tenant requests return 404.
- File paths are canonicalized and checked against the workspace root, including symlink escapes; `.git` is protected.
- Git tokens are encrypted at rest; secrets and tokens are redacted from logs.
- Authentication uses HttpOnly SameSite cookies plus a double-submit CSRF token.

For production, use HTTPS, set `GOLAND_SECURE_COOKIES=true`, use a long administrator password, and expose only the frontend port.

## Configuration

See `.env.example`. Important variables:

| Variable | Meaning |
| --- | --- |
| `GOLAND_MONGO_URI` | MongoDB connection string |
| `GOLAND_WORKSPACE_ROOTS` | Colon-separated allowed workspace roots |
| `GOLAND_ADMIN_EMAIL` / `GOLAND_ADMIN_PASSWORD` | Bootstrap administrator |
| `GOLAND_MASTER_KEY` | Base64 32-byte key for Git-token encryption |
| `GOLAND_ISOLATION` | `auto`, `user`, or `none` |
| `GOLAND_DEV_PERMISSIONS` | Development-only traversal permissions for `/root` toolchains |
| `GOLAND_GOPLS` / `GOLAND_TSSERVER` / `GOLAND_DLV` | Language/debug binaries |
| `GOLAND_JS_DEBUG` / `GOLAND_CHROME` | js-debug adapter and Chromium path |

## Continuous integration

- `CI` runs backend formatting/vet/tests/coverage, frontend lint/typecheck/tests/build, Compose validation and the 800-line source file limit.
- `E2E` runs the Playwright suite on `main` and on manual dispatch. It starts a root backend with Unix UID isolation, installs Chromium, gopls, Delve and the TypeScript language server, and uploads artifacts.

## Documentation

- [Architecture](docs/architecture.md)
- [Security model](docs/security.md)
- [Personal access tokens and MCP](docs/mcp.md)
- [Operations](docs/operations.md)
- [Quality gates](docs/quality-gates.md)

## Layout

```text
backend/                 Go API, auth, files, LSP, PTY, tasks, Git, DAP
frontend/                React IDE
deploy/                  Compose, Dockerfiles, vendored js-debug
.data/                   local Mongo, caches and workspace data (ignored)
```

## Verification commands

```bash
./scripts/check-file-length.sh
cd backend && go test ./... -coverprofile=/tmp/goland-cover.out
./scripts/check-go-coverage.sh /tmp/goland-cover.out 70
cd frontend && pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build
docker compose -f deploy/compose.yml config
```

Playwright runs in the `E2E` GitHub Actions workflow rather than the local iteration loop.
