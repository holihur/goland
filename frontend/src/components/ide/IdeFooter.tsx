import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, GitBranch } from "lucide-react";
import type { Workspace } from "@/lib/types";
import type { WorkspacePlugin } from "@/lib/plugin-types";
import type { PluginStatusState } from "@/lib/usePlugins";
import type { EditorTab } from "./EditorGroups";
import { CheckDot } from "./IDEparts";
import { PluginStatusBar } from "@/components/plugins/PluginStatusBar";
import { cn, fileLanguage } from "@/lib/utils";

function Divider() {
  return <span className="mx-1 h-3 w-px shrink-0 bg-border/70" aria-hidden="true" />;
}

function languageLabel(key: string, plugins: WorkspacePlugin[]) {
  if (key === "go") return "Go";
  if (key === "typescript") return "TS";
  if (key === "javascript") return "JS";
  if (key.startsWith("plugin:")) {
    const [, pluginId, languageId] = key.split(":");
    const plugin = plugins.find((item) => item.id === pluginId);
    const language = plugin?.manifest?.contributes.languages?.find((item) => item.id === languageId || item.languageId === languageId);
    const id = language?.languageId ?? languageId ?? pluginId;
    return id === "typescript" ? "TS" : id === "javascript" ? "JS" : id === "go" ? "Go" : id;
  }
  return key.split(":").pop() ?? key;
}

export function IdeFooter({
  workspace,
  activeTab,
  lineCount,
  lspStatus,
  plugins,
  status,
  pluginErrors,
  problems = 0,
  onRun,
  onShowGit,
  onShowProblems,
}: {
  workspace: Workspace;
  activeTab: EditorTab | null;
  lineCount: number;
  lspStatus: Record<string, string>;
  plugins: WorkspacePlugin[];
  status: Record<string, PluginStatusState>;
  pluginErrors?: Record<string, string>;
  problems?: number;
  onRun: (plugin: WorkspacePlugin, command: string) => void;
  onShowGit: () => void;
  onShowProblems: () => void;
}) {
  const [cursor, setCursor] = useState({ line: 1, column: 1 });

  useEffect(() => {
    setCursor({ line: 1, column: 1 });
    const onCursor = (event: Event) => {
      const detail = (event as CustomEvent<{ path: string; line: number; column: number }>).detail;
      if (detail?.path === activeTab?.path) setCursor({ line: detail.line, column: detail.column });
    };
    window.addEventListener("goland:cursor-changed", onCursor);
    return () => window.removeEventListener("goland:cursor-changed", onCursor);
  }, [activeTab?.path]);

  return (
    <footer className="flex h-6 shrink-0 items-center gap-2 border-t bg-panel px-1.5 text-[10px] text-muted-foreground">
      <div className="flex min-w-0 flex-1 items-center overflow-hidden">
        <button
          type="button"
          className="flex min-w-0 items-center gap-1 rounded px-1 py-0.5 hover:bg-accent hover:text-foreground"
          title="Open source control"
          onClick={onShowGit}
        >
          <GitBranch className="h-3 w-3 shrink-0" />
          <span className="max-w-[120px] truncate">{workspace.branch || "local"}</span>
        </button>

        {activeTab && (
          <>
            <Divider />
            <span
              className="flex min-w-0 items-center gap-1.5 rounded px-1 py-0.5"
              title={`${activeTab.path} · ${lineCount} lines`}
            >
              <span className="shrink-0 font-medium text-foreground/80">{fileLanguage(activeTab.path)}</span>
              <span className="shrink-0 font-code">
                Ln {cursor.line}, Col {cursor.column}
              </span>
              {activeTab.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="Unsaved changes" />}
            </span>
          </>
        )}

        <Divider />
        <span className="hidden shrink-0 items-center gap-1 sm:flex" title="File encoding">
          <CheckDot /> UTF-8
        </span>
        <span className="ml-1 hidden shrink-0 sm:inline" title="Indentation">
          Spaces: 2
        </span>

        {Object.entries(lspStatus).length > 0 && <Divider />}
        <div className="flex min-w-0 items-center gap-1 overflow-hidden">
          {Object.entries(lspStatus).map(([language, state]) => (
            <span
              key={language}
              className="hidden shrink-0 items-center gap-1 rounded px-1 py-0.5 hover:bg-accent/60 md:flex"
              title={`${languageLabel(language, plugins)} language server: ${state}`}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  state === "ready" ? "bg-emerald-400" : state === "connecting" ? "bg-amber-400" : "bg-red-400",
                )}
              />
              <span className="max-w-[90px] truncate">{languageLabel(language, plugins)}</span>
            </span>
          ))}
        </div>

        {(Object.keys(status).length > 0 || Object.keys(pluginErrors ?? {}).length > 0) && <Divider />}
        <PluginStatusBar plugins={plugins} status={status} errors={pluginErrors} onRun={onRun} />
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          className={cn(
            "hidden items-center gap-1 rounded px-1 py-0.5 hover:bg-accent hover:text-foreground md:flex",
            problems > 0 ? "text-amber-300" : "text-muted-foreground",
          )}
          title={problems > 0 ? `${problems} problem${problems === 1 ? "" : "s"} reported` : "No problems reported"}
          onClick={onShowProblems}
        >
          {problems > 0 ? <AlertCircle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
          <span>{problems > 0 ? problems : "No"} problem{problems === 1 ? "" : "s"}</span>
        </button>
        <span className="hidden max-w-[38vw] truncate font-code lg:inline" title={workspace.rootPath}>
          {workspace.rootPath}
        </span>
        <span className="flex shrink-0 items-center gap-1" title="Workspace connection is active">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Connected
        </span>
      </div>
    </footer>
  );
}
