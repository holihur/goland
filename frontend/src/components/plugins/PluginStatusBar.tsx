import { Puzzle } from "lucide-react";
import { pluginIcon } from "@/lib/plugin-icons";
import type { WorkspacePlugin } from "@/lib/plugin-types";
import type { PluginStatusState } from "@/lib/usePlugins";

export function PluginStatusBar({
  plugins,
  status,
  errors = {},
  onRun,
}: {
  plugins: WorkspacePlugin[];
  status: Record<string, PluginStatusState>;
  errors?: Record<string, string>;
  onRun: (plugin: WorkspacePlugin, command: string) => void;
}) {
  return (
    <>
      {Object.entries(errors).map(([pluginId, message]) => {
        const plugin = plugins.find((item) => item.id === pluginId);
        return (
          <span
            key={`error:${pluginId}`}
            title={`${plugin?.name ?? pluginId}: ${message}`}
            role="status"
            className="hidden max-w-[170px] shrink-0 items-center gap-1 rounded px-1 py-0.5 text-red-300 hover:bg-red-500/10 sm:flex"
          >
            <Puzzle className="h-3 w-3 shrink-0" />
            <span className="truncate">{plugin?.name ?? pluginId}: error</span>
          </span>
        );
      })}
      {plugins.flatMap((plugin) =>
        (plugin.manifest?.contributes.status ?? []).map((item) => {
          const state = status[`${plugin.id}:${item.id}`];
          return (
            <button
              key={`${plugin.id}:${item.id}`}
              type="button"
              title={state?.tooltip ?? item.tooltip ?? `${plugin.name}: ${state?.text ?? item.text}`}
              className="hidden max-w-[170px] shrink-0 items-center gap-1 rounded px-1 py-0.5 hover:bg-accent hover:text-foreground sm:flex"
              onClick={() => (item.command ? onRun(plugin, item.command) : undefined)}
            >
              <span className="shrink-0">{pluginIcon(plugin.manifest?.icon, "h-3 w-3")}</span>
              <span className="truncate">{state?.text ?? item.text}</span>
            </button>
          );
        }),
      )}
    </>
  );
}
