import { useCallback, useEffect, useMemo, useState } from "react";
import { loadUserPreferences, updateUserPreference } from "./preferences";
import {
  bindingConflicts,
  loadKeybindingOverrides,
  normalizeKeybinding,
  resolveKeybindings,
  saveKeybindingOverrides,
  type CommandDescriptor,
  type PluginKeybindingContribution,
} from "./commands";

export function useKeybindings(
  userId: string,
  commands: CommandDescriptor[],
  pluginBindings: PluginKeybindingContribution[],
) {
  const [overrides, setOverrides] = useState<Record<string, string>>(() => loadKeybindingOverrides(userId));
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let alive = true;
    setOverrides(loadKeybindingOverrides(userId));
    setHydrated(false);
    void loadUserPreferences(userId).then((data) => {
      if (!alive) return;
      setOverrides(normalizeOverrides(data.keybindings));
      setHydrated(true);
    });
    return () => { alive = false; };
  }, [userId]);

  useEffect(() => {
    saveKeybindingOverrides(userId, overrides);
  }, [overrides, userId]);

  useEffect(() => {
    if (hydrated) updateUserPreference(userId, "keybindings", overrides);
  }, [hydrated, overrides, userId]);

  const bindings = useMemo(
    () => resolveKeybindings(commands, pluginBindings, overrides),
    [commands, pluginBindings, overrides],
  );
  const defaults = useMemo(() => resolveKeybindings(commands, pluginBindings, {}), [commands, pluginBindings]);
  const conflicts = useMemo(() => bindingConflicts(bindings), [bindings]);

  const setBinding = useCallback((commandId: string, value: string) => {
    const normalized = value ? normalizeKeybinding(value) : "";
    setOverrides((current) => {
      const next = { ...current };
      if (!normalized) next[commandId] = "";
      else next[commandId] = normalized;
      return next;
    });
  }, []);

  const resetBinding = useCallback((commandId: string) => {
    setOverrides((current) => {
      const next = { ...current };
      delete next[commandId];
      return next;
    });
  }, []);

  const resetAll = useCallback(() => setOverrides({}), []);

  return { bindings, defaults, overrides, conflicts, setBinding, resetBinding, resetAll };
}

function normalizeOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}
