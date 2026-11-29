import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Workspace } from "@/lib/types";
import type { PluginSourceControlEntry } from "@/lib/usePluginContributions";
import { pluginFrontendAsset } from "@/lib/plugin-api";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";

export interface PluginSourceControlApi {
  pluginId: string;
  workspace: Workspace;
  theme: "light" | "dark";
  language: string;
  openFile: (path: string) => void;
  notify: (level: "info" | "warning" | "error", message: string) => void;
  workspaceChanged: () => void;
}

interface SourceControlElement extends HTMLElement {
  api?: PluginSourceControlApi;
}

interface SourceControlModule {
  default?: CustomElementConstructor;
}

function tagFor(pluginId: string, viewId: string) {
  return `goland-scm-${pluginId}-${viewId}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");
}

export function PluginSourceControl({
  entry,
  workspace,
  onOpenFile,
  onWorkspaceChanged,
}: {
  entry: PluginSourceControlEntry;
  workspace: Workspace;
  onOpenFile: (path: string) => void;
  onWorkspaceChanged: () => void;
}) {
  const { theme } = useTheme();
  const { language } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const elementRef = useRef<SourceControlElement | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const plugin = entry.plugin;
  const sourceControl = entry.sourceControl;

  const sourceApi = useMemo<PluginSourceControlApi>(
    () => ({
      pluginId: plugin.id,
      workspace,
      theme,
      language,
      openFile: onOpenFile,
      notify: (level, message) => {
        if (level === "error") toast.error(message);
        else if (level === "warning") toast.warning(message);
        else toast.info(message);
      },
      workspaceChanged: onWorkspaceChanged,
    }),
    [plugin.id, workspace, theme, language, onOpenFile, onWorkspaceChanged],
  );
  const apiRef = useRef(sourceApi);
  apiRef.current = sourceApi;

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;
    setLoading(true);
    setError("");
    host.replaceChildren();
    const baseTag = tagFor(plugin.id, sourceControl.id);
    const tagName = reloadKey ? `${baseTag}-r${reloadKey}` : baseTag;
    const url = `${pluginFrontendAsset(workspace.id, plugin.id, sourceControl.entry)}${reloadKey ? `?v=${reloadKey}` : ""}`;
    void import(/* @vite-ignore */ url)
      .then((module: SourceControlModule) => {
        if (cancelled) return;
        const Constructor = module.default;
        if (!Constructor) throw new Error("Source control module must default-export a custom element class");
        if (!customElements.get(tagName)) customElements.define(tagName, Constructor);
        const element = document.createElement(tagName) as SourceControlElement;
        element.api = apiRef.current;
        elementRef.current = element;
        host.replaceChildren(element);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        setError(err instanceof Error ? err.message : "Could not load the source control plugin");
      });
    return () => {
      cancelled = true;
      elementRef.current = null;
      host.replaceChildren();
    };
  }, [plugin.id, sourceControl.entry, sourceControl.id, reloadKey, workspace.id]);

  useEffect(() => {
    if (elementRef.current) elementRef.current.api = sourceApi;
  }, [sourceApi]);

  return (
    <div className="relative h-full min-h-0 w-full min-w-0 overflow-hidden bg-background">
      {loading && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-background text-[11px] text-muted-foreground">
          <span className="flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading source control…
          </span>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-background p-6">
          <div className="max-w-sm rounded-xl border border-red-500/25 bg-red-500/5 p-5 text-center">
            <AlertTriangle className="mx-auto mb-2 h-5 w-5 text-red-400" />
            <div className="text-xs font-medium">The source control plugin failed to load</div>
            <p className="mt-1 break-words text-[10px] leading-5 text-muted-foreground">{error}</p>
            <button
              className="mt-4 rounded-md bg-primary px-3 py-1.5 text-[10px] font-medium text-primary-foreground hover:opacity-90"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              Try again
            </button>
          </div>
        </div>
      )}
      <div ref={hostRef} className="h-full min-h-0 w-full min-w-0 overflow-hidden" data-plugin-source-control={`${plugin.id}:${sourceControl.id}`} />
    </div>
  );
}
