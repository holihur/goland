import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { api, ApiError } from "./api";
import { clearDraft } from "./drafts";
import { applyTextEdits } from "./workspaceEdit";
import { readEditorSettings } from "./editorSettings";
import type { LSPClient } from "./lsp";
import type { EditorTab } from "@/components/ide/EditorGroups";

/**
 * Owns the editor save transaction: optional LSP formatting, ETag-guarded
 * write, conflict reload and draft cleanup. Keeping it out of IDE.tsx makes
 * save behavior reusable by tabs, commands and future editor surfaces.
 */
export function useFileSave({
  workspaceId,
  userId,
  tabs,
  setTabs,
  lspClientForPath,
  onSaved,
}: {
  workspaceId: string;
  userId: string;
  tabs: EditorTab[];
  setTabs: Dispatch<SetStateAction<EditorTab[]>>;
  lspClientForPath: (path: string) => LSPClient | null;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState("");

  const saveTab = useCallback(
    async (path: string) => {
      const tab = tabs.find((item) => item.path === path);
      if (!tab || tab.binary || saving) return;
      setSaving(path);
      try {
        let content = tab.content;
        if (readEditorSettings().formatOnSave) {
          const formatter = lspClientForPath(path);
          if (formatter) {
            try {
              const edits = await formatter.formatting(path);
              if (edits.length) {
                const formatted = applyTextEdits(content, edits);
                if (formatted !== content) {
                  content = formatted;
                  setTabs((prev) => prev.map((item) => (item.path === path ? { ...item, content: formatted } : item)));
                }
              }
            } catch {
              // Saving still proceeds with the user's content when formatting fails.
            }
          }
        }
        const result = await api.writeFile(workspaceId, tab.path, content, tab.etag);
        setTabs((prev) =>
          prev.map((item) =>
            item.path === path ? { ...item, content: result.content ?? item.content, etag: result.etag, dirty: false } : item,
          ),
        );
        clearDraft(userId, workspaceId, path);
        void lspClientForPath(path)?.saveDocument(path, content).catch(() => undefined);
        toast.success(`Saved ${tab.name}`);
        onSaved();
      } catch (err) {
        if (err instanceof ApiError && err.code === "conflict") {
          if (window.confirm("This file changed on disk. Reload it and discard your local edits?")) {
            try {
              const fresh = await api.readFile(workspaceId, path);
              clearDraft(userId, workspaceId, path);
              setTabs((prev) =>
                prev.map((item) =>
                  item.path === path
                    ? { ...item, content: fresh.content ?? "", etag: fresh.etag, dirty: false, binary: fresh.binary }
                    : item,
                ),
              );
            } catch {
              // keep local content
            }
          }
        } else {
          toast.error(err instanceof ApiError ? err.message : "Save failed");
        }
      } finally {
        setSaving("");
      }
    },
    [tabs, saving, workspaceId, userId, lspClientForPath, setTabs, onSaved],
  );

  return { saving, saveTab };
}
