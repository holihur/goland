import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { PluginViewerEntry } from "@/lib/usePluginContributions";
import type { Workspace } from "@/lib/types";
import { pluginFrontendAsset } from "@/lib/plugin-api";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";

export interface PluginViewerApi {
  pluginId: string;
  workspace: Workspace;
  theme: "light" | "dark";
  language: string;
  path: string;
  name: string;
  kind: "image" | "pdf" | "hex";
  url: string;
  read: () => Promise<{ data: Uint8Array; etag: string; size: number }>;
  save: (data: Uint8Array, etag?: string) => Promise<{ etag: string; size: number }>;
  notify: (level: "info" | "warning" | "error", message: string) => void;
  setStatus: (text: string, kind?: "info" | "success" | "error" | "running") => void;
  openFile: (path: string) => void;
}

interface ViewerElement extends HTMLElement {
  api?: PluginViewerApi;
}

interface ViewerModule {
  default?: CustomElementConstructor;
}

function tagFor(pluginId: string, viewerId: string) {
  return `goland-viewer-${pluginId}-${viewerId}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");
}

export function PluginViewer({
  entry,
  workspace,
  path,
  name,
  onOpenFile,
}: {
  entry: PluginViewerEntry;
  workspace: Workspace;
  path: string;
  name: string;
  onOpenFile: (path: string) => void;
}) {
  const { theme } = useTheme();
  const { language } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const elementRef = useRef<ViewerElement | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const plugin = entry.plugin;
  const viewer = entry.viewer;

  const viewerApi = useMemo<PluginViewerApi>(
    () => ({
      pluginId: plugin.id,
      workspace,
      theme,
      language,
      path,
      name,
      kind: viewer.kind,
      url: api.rawFileUrl(workspace.id, path),
      read: async () => {
        const result = await api.readBinary(workspace.id, path);
        return { data: new Uint8Array(result.data), etag: result.etag, size: result.size };
      },
      save: (data, etag = "") => api.writeBinary(workspace.id, path, data, etag),
      notify: (level, message) => {
        if (level === "error") toast.error(message);
        else if (level === "warning") toast.warning(message);
        else toast.info(message);
      },
      setStatus: () => undefined,
      openFile: onOpenFile,
    }),
    [plugin.id, workspace, theme, language, path, name, viewer.kind, onOpenFile],
  );
  const apiRef = useRef(viewerApi);
  apiRef.current = viewerApi;

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;
    setLoading(true);
    setError("");
    host.replaceChildren();
    const baseTag = tagFor(plugin.id, viewer.id);
    const tagName = reloadKey ? `${baseTag}-r${reloadKey}` : baseTag;
    const url = `${pluginFrontendAsset(workspace.id, plugin.id, viewer.entry)}${reloadKey ? `?v=${reloadKey}` : ""}`;
    void import(/* @vite-ignore */ url)
      .then((module: ViewerModule) => {
        if (cancelled) return;
        const Constructor = module.default;
        if (!Constructor) throw new Error("Viewer module must default-export a custom element class");
        if (!customElements.get(tagName)) customElements.define(tagName, Constructor);
        const element = document.createElement(tagName) as ViewerElement;
        element.setAttribute("data-full-bleed", "");
        element.api = apiRef.current;
        elementRef.current = element;
        host.replaceChildren(element);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        setError(err instanceof Error ? err.message : "Could not load the viewer plugin");
      });
    return () => {
      cancelled = true;
      elementRef.current = null;
      host.replaceChildren();
    };
  }, [plugin.id, viewer.entry, viewer.id, reloadKey, workspace.id]);

  useEffect(() => {
    if (elementRef.current) elementRef.current.api = viewerApi;
  }, [viewerApi]);

  return (
    <div className="relative h-full min-h-0 w-full min-w-0 overflow-hidden bg-background">
      {loading && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-background text-[11px] text-muted-foreground">
          <span className="flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading {viewer.title}…
          </span>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-background p-6">
          <div className="max-w-sm rounded-xl border border-red-500/25 bg-red-500/5 p-5 text-center">
            <AlertTriangle className="mx-auto mb-2 h-5 w-5 text-red-400" />
            <div className="text-xs font-medium">The viewer plugin failed to load</div>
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
      <div ref={hostRef} className="h-full min-h-0 w-full min-w-0 overflow-hidden" data-plugin-viewer={`${plugin.id}:${viewer.id}`} />
    </div>
  );
}
