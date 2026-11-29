import { useCallback } from "react";
import { Puzzle } from "lucide-react";
import { pluginIcon } from "./plugin-icons";
import { toast } from "sonner";
import { ApiError } from "./api";
import type { PaletteAction } from "@/components/editor/paletteTypes";
import type { PluginKeybindingContribution } from "./commands";
import type { PluginMenuContribution } from "./menus";
import type { SideView } from "./layout";
import { pluginLspSocket } from "./plugin-api";
import type { PluginRun, PluginSourceControl, PluginViewer, WorkspacePlugin } from "./plugin-types";
import { usePlugins } from "./usePlugins";

export interface PluginViewerEntry {
  plugin: WorkspacePlugin;
  viewer: PluginViewer;
}

export interface PluginSourceControlEntry {
  plugin: WorkspacePlugin;
  sourceControl: PluginSourceControl;
}

export interface PluginRunEntry {
  plugin: WorkspacePlugin;
  run: PluginRun;
}

export function usePluginContributions(workspaceId: string, activePath: string, getCursorLine: () => number) {
  const runtime = usePlugins(workspaceId);

  const runPluginCommand = useCallback(
    (plugin: WorkspacePlugin, commandId: string, extra: Record<string, unknown> = {}) => {
      void runtime
        .execute(plugin.id, commandId, {
          path: activePath || undefined,
          selection: activePath
            ? { startLine: getCursorLine(), startColumn: 1, endLine: getCursorLine(), endColumn: 1 }
            : undefined,
          inputs: extra,
        })
        .then((result) => {
          const output = result.output.trim();
          if (output) toast.info(output.length > 400 ? `${output.slice(0, 400)}…` : output);
        })
        .catch((err) => toast.error(err instanceof ApiError ? err.message : "Plugin command failed"));
    },
    [runtime, activePath, getCursorLine],
  );

  const runPluginTarget = useCallback(
    (entry: PluginRunEntry) => {
      const label = `${entry.plugin.name}: ${entry.run.label}`;
      window.dispatchEvent(new CustomEvent("goland:plugin-run-output", { detail: { text: `$ ${label}\n`, reset: true } }));
      void runtime
        .execute(entry.plugin.id, entry.run.command, { inputs: entry.run.inputs, path: activePath || undefined })
        .then((result) => {
          const output = result.output.trim();
          window.dispatchEvent(new CustomEvent("goland:plugin-run-output", {
            detail: { text: `${output || "(no output)"}\n[$ finished]\n`, reset: false },
          }));
        })
        .catch((err) => {
          const message = err instanceof ApiError ? err.message : "Plugin run target failed";
          window.dispatchEvent(new CustomEvent("goland:plugin-run-output", {
            detail: { text: `[error] ${message}\n`, reset: false },
          }));
          toast.error(message);
        });
    },
    [runtime, activePath],
  );

  const pluginPanels = runtime.enabled.flatMap((plugin) => {
    const fallbackIcon = plugin.manifest?.icon;
    return [
      ...(plugin.manifest?.contributes.panels ?? []).map((panel) => ({
        view: `plugin:${plugin.id}:${panel.id}` as SideView,
        title: panel.title,
        icon: pluginIcon(panel.icon ?? fallbackIcon, "h-[18px] w-[18px]"),
      })),
      ...(plugin.manifest?.contributes.frontends ?? []).map((frontend) => ({
        view: `plugin:${plugin.id}:${frontend.id}` as SideView,
        title: frontend.title,
        icon: pluginIcon(frontend.icon ?? fallbackIcon, "h-[18px] w-[18px]"),
      })),
    ];
  });

  const pluginEditorActions = activePath
    ? runtime.enabled.flatMap((plugin) =>
        (plugin.manifest?.contributes.editorActions ?? []).map((action) => ({
          id: `${plugin.id}:${action.id}`,
          title: `${plugin.name}: ${action.title}`,
          onSelect: () => runPluginCommand(plugin, action.command),
        })),
      )
    : [];

  const pluginViewers: PluginViewerEntry[] = runtime.enabled.flatMap((plugin) =>
    (plugin.manifest?.contributes.viewers ?? []).map((viewer) => ({ plugin, viewer })),
  );
  const pluginRuns: PluginRunEntry[] = runtime.enabled.flatMap((plugin) =>
    (plugin.manifest?.contributes.runs ?? []).map((run) => ({ plugin, run })),
  );
  const sourceControlPlugin = runtime.enabled.find((plugin) => plugin.manifest?.contributes.sourceControl);
  const sourceControl: PluginSourceControlEntry | null = sourceControlPlugin?.manifest?.contributes.sourceControl
    ? { plugin: sourceControlPlugin, sourceControl: sourceControlPlugin.manifest.contributes.sourceControl }
    : null;

  const pluginKeybindings: PluginKeybindingContribution[] = runtime.enabled.flatMap((plugin) =>
    (plugin.manifest?.contributes.keybindings ?? []).map((binding) => ({
      pluginId: plugin.id,
      pluginName: plugin.name,
      commandId: `plugin:${plugin.id}:${binding.command}`,
      key: binding.key,
    })),
  );

  const pluginMenus: PluginMenuContribution[] = runtime.enabled.flatMap((plugin) =>
    (plugin.manifest?.contributes.menus ?? []).flatMap((menu) =>
      menu.items.map((item) => ({
        pluginId: plugin.id,
        pluginName: plugin.name,
        menuId: menu.id,
        label: menu.label,
        commandId: `plugin:${plugin.id}:${item.command}`,
        group: item.group,
      })),
    ),
  );

  const pluginPaletteActions: PaletteAction[] = [
    ...runtime.enabled.flatMap((plugin) =>
      (plugin.manifest?.contributes.commands ?? []).map((command) => {
        const commandId = `plugin:${plugin.id}:${command.id}`;
        const prefix = `${plugin.name}: `;
        return {
          id: commandId,
          label: command.title.startsWith(prefix) ? command.title : `${prefix}${command.title}`,
          description: command.description,
          category: command.category || "Plugins",
          source: plugin.name,
          defaultKey: pluginKeybindings.find((binding) => binding.commandId === commandId)?.key,
          icon: pluginIcon(plugin.manifest?.icon, "h-3.5 w-3.5"),
          run: () => runPluginCommand(plugin, command.id),
        };
      }),
    ),
    ...pluginRuns.map((entry) => ({
      id: `run:${entry.plugin.id}:${entry.run.id}`,
      label: `Run: ${entry.run.label}`,
      description: entry.run.description || `Run target from ${entry.plugin.name}`,
      category: "Run",
      source: entry.plugin.name,
      icon: <Puzzle className="h-3.5 w-3.5" />,
      run: () => runPluginCommand(entry.plugin, entry.run.command, entry.run.inputs),
    })),
    ...pluginEditorActions.map((action) => ({
      id: `editor:${action.id}`,
      label: action.title,
      description: "Plugin editor action",
      category: "Plugins",
      source: action.title.split(":")[0] || "Plugin",
      icon: <Puzzle className="h-3.5 w-3.5" />,
      run: action.onSelect,
    })),
  ];

  return {
    ...runtime,
    runPluginCommand,
    runPluginTarget,
    pluginPanels,
    pluginEditorActions,
    pluginPaletteActions,
    pluginKeybindings,
    pluginMenus,
    pluginViewers,
    pluginRuns,
    sourceControl,
    lspSocket: pluginLspSocket,
  };
}
