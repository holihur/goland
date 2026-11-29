export type ViewerKind = "code" | "image" | "pdf" | "hex";

export interface FileAssociationOverrides {
  [target: string]: ViewerKind;
}

export const IMAGE_EXTENSIONS = [
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".svg", ".avif", ".tif", ".tiff",
];

export const PDF_EXTENSIONS = [".pdf"];

export const HEX_EXTENSIONS = [
  ".bin", ".dat", ".class", ".o", ".so", ".a", ".wasm", ".exe", ".dll", ".dylib",
  ".zip", ".gz", ".bz2", ".xz", ".7z", ".jar", ".woff", ".woff2", ".ttf", ".otf",
];

const IMAGE_SET = new Set(IMAGE_EXTENSIONS);
const PDF_SET = new Set(PDF_EXTENSIONS);
const HEX_SET = new Set(HEX_EXTENSIONS);
const STORAGE_PREFIX = "goland.fileAssociations.";

export function associationTarget(path: string): string {
  const name = (path.split("/").pop() ?? path).toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot) : name;
}

export function normalizeAssociationTarget(value: string): string | null {
  const target = value.trim().toLowerCase();
  if (!target || target.length > 80) return null;
  if (target.startsWith(".")) return /^\.[a-z0-9][a-z0-9.+-]*$/.test(target) ? target : null;
  return /^[a-z0-9][a-z0-9._+-]*$/.test(target) ? target : null;
}

export function defaultViewerForPath(path: string): ViewerKind {
  const target = associationTarget(path);
  if (PDF_SET.has(target)) return "pdf";
  if (HEX_SET.has(target)) return "hex";
  if (IMAGE_SET.has(target)) return "image";
  return "code";
}

export function viewerForPath(path: string, overrides: FileAssociationOverrides): ViewerKind {
  return overrides[associationTarget(path)] ?? defaultViewerForPath(path);
}

export function viewerLabel(viewer: ViewerKind): string {
  return viewer === "image"
    ? "Image viewer"
    : viewer === "pdf"
      ? "PDF viewer"
      : viewer === "hex"
        ? "Hex editor"
        : "Code editor";
}

export function normalizeFileAssociations(raw: unknown): FileAssociationOverrides {
  if (!raw || typeof raw !== "object") return {};
  const result: FileAssociationOverrides = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const target = normalizeAssociationTarget(key);
    if (!target || (value !== "code" && value !== "image" && value !== "pdf" && value !== "hex")) continue;
    result[target] = value;
  }
  return result;
}

export function loadFileAssociations(userId: string): FileAssociationOverrides {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return {};
    return normalizeFileAssociations(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function saveFileAssociations(userId: string, overrides: FileAssociationOverrides) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(overrides));
  } catch {
    // ignore storage failures
  }
}
