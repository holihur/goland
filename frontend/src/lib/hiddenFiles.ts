import { baseName } from "./filePaths";

const STORAGE_PREFIX = "goland.hiddenFiles.";
const MAX_PATTERNS = 100;
const MAX_PATTERN_LENGTH = 200;
const cache = new Map<string, RegExp>();

export function normalizeHiddenPattern(value: string): string | null {
  let pattern = value.trim().replaceAll("\\", "/");
  while (pattern.startsWith("./")) pattern = pattern.slice(2);
  pattern = pattern.replace(/\/+$/, "");
  if (!pattern || pattern.length > MAX_PATTERN_LENGTH) return null;
  for (const char of pattern) if (char.charCodeAt(0) < 32) return null;
  return pattern;
}

export function normalizeHiddenPatterns(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const pattern = normalizeHiddenPattern(value);
    if (pattern && !result.includes(pattern)) result.push(pattern);
    if (result.length >= MAX_PATTERNS) break;
  }
  return result;
}

function globRegex(pattern: string): RegExp {
  const cached = cache.get(pattern);
  if (cached) return cached;
  let source = "";
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === "*") {
      if (pattern[index + 1] === "*") {
        source += ".*";
        index += 1;
      } else {
        source += "[^/]*";
      }
    } else if (char === "?") {
      source += "[^/]";
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  const compiled = new RegExp(`^${source}$`);
  cache.set(pattern, compiled);
  return compiled;
}

export function isHiddenPath(path: string, patterns: string[]): boolean {
  if (!path || patterns.length === 0) return false;
  const name = baseName(path);
  for (const pattern of patterns) {
    if (pattern.includes("/")) {
      if (globRegex(pattern).test(path)) return true;
      if (pattern.endsWith("/**")) {
        const prefix = pattern.slice(0, -3);
        if (path === prefix || path.startsWith(`${prefix}/`)) return true;
      }
    } else {
      const matcher = globRegex(pattern);
      if (matcher.test(name) || path.split("/").some((segment) => matcher.test(segment))) return true;
    }
  }
  return false;
}

export function visibleHiddenPath(path: string, patterns: string[]) {
  return !isHiddenPath(path, patterns);
}

export function loadHiddenPatterns(userId: string): string[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    return raw ? normalizeHiddenPatterns(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveHiddenPatterns(userId: string, patterns: string[]) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(normalizeHiddenPatterns(patterns)));
  } catch {
    // Storage failures must not break the explorer.
  }
}
