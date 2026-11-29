export function parentPath(path: string) {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

export function baseName(path: string) {
  return path.split("/").pop() ?? path;
}

/** True when moving `source` into `targetDir` changes its location safely. */
export function canMovePath(source: string, targetDir: string) {
  if (!source) return false;
  if (parentPath(source) === targetDir) return false;
  return source !== targetDir && !targetDir.startsWith(`${source}/`);
}

export function moveDestination(source: string, targetDir: string) {
  return targetDir ? `${targetDir}/${baseName(source)}` : baseName(source);
}

/** Maps a path or any descendant when a file/folder is moved. */
export function remapPath(path: string, from: string, to: string) {
  if (path === from) return to;
  if (from && path.startsWith(`${from}/`)) return `${to}${path.slice(from.length)}`;
  return path;
}

export function remapPathRecord<T>(record: Record<string, T>, from: string, to: string) {
  const next: Record<string, T> = {};
  for (const [path, value] of Object.entries(record)) next[remapPath(path, from, to)] = value;
  return next;
}
