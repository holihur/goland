import { lazy, Suspense } from "react";
import { Puzzle } from "lucide-react";
import { PluginViewer } from "@/components/plugins/PluginViewer";
import type { PluginViewerEntry } from "@/lib/usePluginContributions";
import type { Diagnostic, Workspace } from "@/lib/types";
import type { LSPClient, SourceLocation } from "@/lib/lsp";
import type { EditorTab } from "./EditorGroups";

const CodeEditor = lazy(() => import("@/components/editor/CodeEditor").then((module) => ({ default: module.CodeEditor })));

const VIEWER_HINTS: Record<string, string> = {
  image: "Install and enable an image viewer plugin from the Plugins panel.",
  pdf: "Install and enable a PDF viewer plugin from the Plugins panel.",
  hex: "Install and enable a hex editor plugin from the Plugins panel.",
};

export function EditorPane({
  workspace,
  path,
  tabs,
  diagnostics,
  lspClients,
  lspTargetForPath,
  jumpTo,
  breakpoints,
  toggleBreakpoint,
  updateContent,
  saveTab,
  rememberCursor,
  rememberScroll,
  viewStateRef,
  viewerPlugins,
  onOpenFile,
}: {
  workspace: Workspace;
  path: string;
  tabs: EditorTab[];
  diagnostics: Record<string, Diagnostic[]>;
  lspClients: Record<string, LSPClient>;
  lspTargetForPath: (path: string) => { key: string } | null;
  jumpTo: (SourceLocation & { nonce: number }) | null;
  breakpoints: Record<string, number[]>;
  toggleBreakpoint: (path: string, line: number) => void;
  updateContent: (path: string, content: string) => void;
  saveTab: (path: string) => Promise<void>;
  rememberCursor: (path: string, line: number, column: number) => void;
  rememberScroll: (path: string, scrollTop: number) => void;
  viewStateRef: React.RefObject<Record<string, { line: number; scrollTop: number }>>;
  viewerPlugins: PluginViewerEntry[];
  onOpenFile: (path: string) => void;
}) {
  const tab = tabs.find((item) => item.path === path);
  if (!tab) return null;
  const viewerKind = tab.viewer && tab.viewer !== "code" ? tab.viewer : tab.binary ? "hex" : null;
  if (viewerKind) {
    const entry = viewerPlugins.find((item) => item.viewer.kind === viewerKind);
    if (entry) {
      return (
        <PluginViewer
          key={`${entry.plugin.id}:${entry.viewer.id}:${tab.path}`}
          entry={entry}
          workspace={workspace}
          path={tab.path}
          name={tab.name}
          onOpenFile={onOpenFile}
        />
      );
    }
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="max-w-sm text-center">
          <Puzzle className="mx-auto h-9 w-9 text-muted-foreground" />
          <h2 className="mt-3 text-sm font-medium">Viewer plugin required</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {VIEWER_HINTS[viewerKind] ?? "Install a viewer plugin to open this file."}
          </p>
        </div>
      </div>
    );
  }
  const state = viewStateRef.current?.[path];
  return (
    <Suspense fallback={<div className="grid h-full place-items-center text-xs text-muted-foreground">Loading editor…</div>}>
      <CodeEditor
        key={path}
        path={path}
        value={tab.content}
        onChange={(value) => updateContent(path, value)}
        onSave={() => void saveTab(path)}
        diagnostics={diagnostics[path] ?? []}
        lsp={lspClients[lspTargetForPath(path)?.key ?? ""] ?? null}
        jumpTo={jumpTo?.path === path ? jumpTo : null}
        breakpoints={breakpoints[path] ?? []}
        onToggleBreakpoint={(line) => toggleBreakpoint(path, line)}
        initialCursorLine={state?.line ?? 0}
        initialScrollTop={state?.scrollTop ?? 0}
        onCursorChange={(line, column) => rememberCursor(path, line, column)}
        onScrollChange={(scrollTop) => rememberScroll(path, scrollTop)}
      />
    </Suspense>
  );
}
