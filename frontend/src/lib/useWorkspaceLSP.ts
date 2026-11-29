import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LSPClient, languageForPath } from "./lsp";
import { pluginLspSocket } from "./plugin-api";
import type { Diagnostic } from "./types";
import type { WorkspacePlugin } from "./plugin-types";

export interface LSPTarget {
  key: string;
  language: string;
  socketUrl?: string;
}

/**
 * Owns language-server clients independently of the IDE component. The IDE only
 * supplies the active path and receives diagnostics/status updates; cursor and
 * plugin changes no longer force the whole editor tree to re-render.
 */
export function useWorkspaceLSP({
  workspaceId,
  workspaceRoot,
  activePath,
  plugins,
  onDiagnostics,
}: {
  workspaceId: string;
  workspaceRoot: string;
  activePath: string | null;
  plugins: WorkspacePlugin[];
  onDiagnostics: (path: string, diagnostics: Diagnostic[]) => void;
}) {
  const [clients, setClients] = useState<Record<string, LSPClient>>({});
  const [status, setStatus] = useState<Record<string, string>>({});
  const clientsRef = useRef<Record<string, LSPClient>>({});
  const notified = useRef<Set<string>>(new Set());
  const diagnosticsRef = useRef(onDiagnostics);
  diagnosticsRef.current = onDiagnostics;

  const pluginLanguageForPath = useCallback(
    (path: string) => {
      const lower = path.toLowerCase();
      for (const plugin of plugins) {
        for (const language of plugin.manifest?.contributes.languages ?? []) {
          if (language.extensions.some((extension) => lower.endsWith(extension))) {
            return { plugin, language };
          }
        }
      }
      return null;
    },
    [plugins],
  );

  const targetForPath = useCallback(
    (path: string): LSPTarget | null => {
      const pluginLanguage = pluginLanguageForPath(path);
      if (pluginLanguage) {
        return {
          key: `plugin:${pluginLanguage.plugin.id}:${pluginLanguage.language.id}`,
          language: pluginLanguage.language.languageId,
          socketUrl: pluginLspSocket(workspaceId, pluginLanguage.plugin.id, pluginLanguage.language.id),
        };
      }
      const builtin = languageForPath(path);
      if (builtin) return { key: builtin, language: builtin };
      return null;
    },
    [pluginLanguageForPath, workspaceId],
  );

  const clientForPath = useCallback(
    (path: string): LSPClient | null => {
      const target = targetForPath(path);
      return target ? (clientsRef.current[target.key] ?? null) : null;
    },
    [targetForPath],
  );

  useEffect(() => {
    if (!activePath) return;
    const target = targetForPath(activePath);
    if (!target || clientsRef.current[target.key]) return;
    const client = new LSPClient(
      workspaceId,
      workspaceRoot,
      target.language,
      (file, items) => diagnosticsRef.current(file, items),
      (next) => setStatus((current) => ({ ...current, [target.key]: next })),
      (message) => {
        if (notified.current.has(target.key)) return;
        notified.current.add(target.key);
        toast.error(message);
      },
      target.socketUrl,
    );
    clientsRef.current[target.key] = client;
    setClients({ ...clientsRef.current });
  }, [activePath, workspaceId, workspaceRoot, targetForPath]);

  useEffect(() => {
    const ref = clientsRef;
    return () => {
      for (const client of Object.values(ref.current)) client?.dispose();
      ref.current = {};
    };
  }, []);

  return {
    lspClients: clients,
    lspStatus: status,
    lspTargetForPath: targetForPath,
    lspClientForPath: clientForPath,
    pluginLanguageForPath,
  };
}
