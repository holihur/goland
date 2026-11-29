import { useCallback, useEffect, useMemo, useState } from "react";
import { loadHiddenPatterns, normalizeHiddenPattern, normalizeHiddenPatterns, saveHiddenPatterns } from "./hiddenFiles";
import { loadUserPreferences, updateUserPreference } from "./preferences";

const CHANGE_EVENT = "goland:hidden-files-changed";

interface HiddenFilesChange {
  userId: string;
  patterns: string[];
}

export function useHiddenFiles(userId: string) {
  const [patterns, setPatterns] = useState<string[]>(() => loadHiddenPatterns(userId));
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let alive = true;
    setPatterns(loadHiddenPatterns(userId));
    setHydrated(false);
    void loadUserPreferences(userId).then((data) => {
      if (!alive) return;
      setPatterns(normalizeHiddenPatterns(data.hiddenFiles));
      setHydrated(true);
    });
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<HiddenFilesChange>).detail;
      if (detail?.userId === userId) setPatterns(detail.patterns);
    };
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(CHANGE_EVENT, onChange);
    };
  }, [userId]);

  useEffect(() => {
    saveHiddenPatterns(userId, patterns);
  }, [patterns, userId]);
  useEffect(() => {
    if (hydrated) updateUserPreference(userId, "hiddenFiles", patterns);
  }, [hydrated, patterns, userId]);

  const publish = useCallback(
    (next: string[]) => {
      const normalized = normalizeHiddenPatterns(next);
      setPatterns(normalized);
      window.dispatchEvent(new CustomEvent<HiddenFilesChange>(CHANGE_EVENT, { detail: { userId, patterns: normalized } }));
    },
    [userId],
  );

  const addPattern = useCallback(
    (value: string) => {
      const pattern = normalizeHiddenPattern(value);
      if (!pattern) return false;
      if (patterns.includes(pattern)) return true;
      publish([...patterns, pattern]);
      return true;
    },
    [patterns, publish],
  );

  const removePattern = useCallback((pattern: string) => publish(patterns.filter((item) => item !== pattern)), [patterns, publish]);
  const resetPatterns = useCallback(() => publish([]), [publish]);

  return useMemo(
    () => ({ patterns, addPattern, removePattern, resetPatterns }),
    [patterns, addPattern, removePattern, resetPatterns],
  );
}
