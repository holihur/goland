import { useCallback, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { EditorTab } from "@/components/ide/EditorGroups";
import type { Diagnostic } from "./types";
import type { ViewerKind } from "./fileAssociations";
import { baseName, remapPath, remapPathRecord } from "./filePaths";
import { clearDraft, writeDraft } from "./drafts";

export function useFileRename({
  userId,
  workspaceId,
  tabsRef,
  setTabs,
  setDiagnostics,
  setBreakpoints,
  viewStateRef,
  viewerFor,
  remapLayoutPaths,
}: {
  userId: string;
  workspaceId: string;
  tabsRef: RefObject<EditorTab[]>;
  setTabs: Dispatch<SetStateAction<EditorTab[]>>;
  setDiagnostics: Dispatch<SetStateAction<Record<string, Diagnostic[]>>>;
  setBreakpoints: Dispatch<SetStateAction<Record<string, number[]>>>;
  viewStateRef: RefObject<Record<string, { line: number; scrollTop: number }>>;
  viewerFor: (path: string) => ViewerKind;
  remapLayoutPaths: (from: string, to: string) => void;
}) {
  return useCallback(
    (from: string, to: string) => {
      if (!from || !to || from === to) return;
      for (const tab of tabsRef.current) {
        const nextPath = remapPath(tab.path, from, to);
        if (nextPath === tab.path) continue;
        if (tab.dirty && !tab.binary) writeDraft(userId, workspaceId, nextPath, tab.content, tab.etag);
        clearDraft(userId, workspaceId, tab.path);
      }
      setTabs((current) =>
        current.map((tab) => {
          const nextPath = remapPath(tab.path, from, to);
          if (nextPath === tab.path) return tab;
          return { ...tab, path: nextPath, name: baseName(nextPath), viewer: viewerFor(nextPath) };
        }),
      );
      setDiagnostics((current) => remapPathRecord(current, from, to));
      setBreakpoints((current) => remapPathRecord(current, from, to));
      const states = viewStateRef.current;
      if (states) {
        const remapped: typeof states = {};
        for (const [path, state] of Object.entries(states)) remapped[remapPath(path, from, to)] = state;
        viewStateRef.current = remapped;
      }
      remapLayoutPaths(from, to);
    },
    [userId, workspaceId, tabsRef, setTabs, setDiagnostics, setBreakpoints, viewStateRef, viewerFor, remapLayoutPaths],
  );
}
