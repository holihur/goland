import { useCallback, useEffect, useMemo, useState } from "react";
import {
  loadFileAssociations,
  normalizeFileAssociations,
  saveFileAssociations,
  viewerForPath,
  type FileAssociationOverrides,
  type ViewerKind,
} from "./fileAssociations";
import { loadUserPreferences, updateUserPreference } from "./preferences";

export function useFileAssociations(userId: string) {
  const [overrides, setOverrides] = useState<FileAssociationOverrides>(() => loadFileAssociations(userId));
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let alive = true;
    setOverrides(loadFileAssociations(userId));
    setHydrated(false);
    void loadUserPreferences(userId).then((data) => {
      if (!alive) return;
      setOverrides(normalizeFileAssociations(data.fileAssociations));
      setHydrated(true);
    });
    return () => { alive = false; };
  }, [userId]);
  useEffect(() => {
    saveFileAssociations(userId, overrides);
  }, [overrides, userId]);
  useEffect(() => {
    if (hydrated) updateUserPreference(userId, "fileAssociations", overrides);
  }, [hydrated, overrides, userId]);

  const setAssociation = useCallback((target: string, viewer: ViewerKind) => {
    setOverrides((current) => ({ ...current, [target]: viewer }));
  }, []);
  const removeAssociation = useCallback((target: string) => {
    setOverrides((current) => {
      const next = { ...current };
      delete next[target];
      return next;
    });
  }, []);
  const resetAssociations = useCallback(() => setOverrides({}), []);
  const viewerFor = useCallback((path: string) => viewerForPath(path, overrides), [overrides]);

  return useMemo(
    () => ({ overrides, setAssociation, removeAssociation, resetAssociations, viewerFor }),
    [overrides, setAssociation, removeAssociation, resetAssociations, viewerFor],
  );
}
