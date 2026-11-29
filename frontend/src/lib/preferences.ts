import { api } from "./api";

type PreferencesData = Record<string, unknown>;

let cachedUser = "";
let cachedData: PreferencesData = {};
let cachedLoaded = false;
let loading: Promise<PreferencesData> | null = null;
let pending: PreferencesData = {};
let saveTimer: number | null = null;

export async function loadUserPreferences(userId: string): Promise<PreferencesData> {
  if (cachedUser === userId && cachedLoaded) return cachedData;
  if (cachedUser === userId && loading) return loading;
  cachedUser = userId;
  cachedLoaded = false;
  loading = api
    .preferences()
    .then((result) => {
      cachedData = result.data && typeof result.data === "object" ? result.data : {};
      cachedLoaded = true;
      return cachedData;
    })
    .catch(() => ({}))
    .finally(() => {
      cachedLoaded = true;
      loading = null;
    });
  return loading;
}

export function updateUserPreference(userId: string, key: string, value: unknown) {
  if (cachedUser !== userId) {
    cachedUser = userId;
    cachedData = {};
  }
  cachedData = { ...cachedData, [key]: value };
  pending = { ...pending, [key]: value };
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    const data = pending;
    pending = {};
    if (Object.keys(data).length === 0) return;
    void api.savePreferences(data).catch(() => {
      // Local storage remains the offline fallback; retry on the next change.
      pending = { ...data, ...pending };
    });
  }, 400);
}

export function resetPreferenceCache() {
  cachedUser = "";
  cachedData = {};
  cachedLoaded = false;
  pending = {};
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = null;
}
