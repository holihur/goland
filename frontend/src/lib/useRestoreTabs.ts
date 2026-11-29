import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Diagnostic, FileContent } from "./types";
import type { EditorTab } from "@/components/ide/EditorGroups";
import { groupOfPath, type LayoutState } from "./layout";
import type { ViewerKind } from "./fileAssociations";
import { loadEditorTab } from "./editorTabs";

export function useRestoreTabs({
  workspaceId,
  paths,
  layout,
  viewerFor,
  draftForFile,
  setTabs,
  setDiagnostics,
  unassignTab,
  selectTab,
}: {
  workspaceId: string;
  paths: string[];
  layout: LayoutState;
  viewerFor: (path: string) => ViewerKind;
  draftForFile: (path: string, file: FileContent) => { content: string; etag?: string; dirty: boolean };
  setTabs: Dispatch<SetStateAction<EditorTab[]>>;
  setDiagnostics: Dispatch<SetStateAction<Record<string, Diagnostic[]>>>;
  unassignTab: (path: string) => void;
  selectTab: (groupId: string, path: string) => void;
}) {
  const [ready, setReady] = useState(paths.length === 0);
  const initialLayout = useRef(layout);

  useEffect(() => {
    if (!paths.length) {
      setReady(true);
      return;
    }
    let cancelled = false;
    setReady(false);
    const restore = async () => {
      for (const path of paths) {
        try {
          const tab = await loadEditorTab({ workspaceId, path, viewerFor, draftForFile });
          if (cancelled) return;
          setTabs((previous) => (previous.some((item) => item.path === path) ? previous : [...previous, tab]));
          if (tab.viewer === "code") {
            setDiagnostics((current) => ({ ...current, [path]: current[path] ?? [] }));
          }
        } catch {
          if (!cancelled) unassignTab(path);
        }
      }
      const initial = initialLayout.current;
      const target = initial.groups[initial.activeGroupId]?.activePath;
      const group = target ? groupOfPath(initial, target) : null;
      if (!cancelled && group && target) selectTab(group, target);
      if (!cancelled) setReady(true);
    };
    void restore();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, paths]);

  return ready;
}
