import { api, ApiError } from "./api";
import type { FileContent } from "./types";
import type { ViewerKind } from "./fileAssociations";
import type { EditorTab } from "@/components/ide/EditorGroups";

export async function loadEditorTab({
  workspaceId,
  path,
  viewerFor,
  draftForFile,
}: {
  workspaceId: string;
  path: string;
  viewerFor: (path: string) => ViewerKind;
  draftForFile: (path: string, file: FileContent) => { content: string; etag?: string; dirty: boolean };
}): Promise<EditorTab> {
  const viewer = viewerFor(path);
  const name = path.split("/").pop() ?? path;
  if (viewer !== "code") {
    return { path, name, content: "", binary: true, dirty: false, viewer };
  }
  let file: FileContent;
  try {
    file = await api.readFile(workspaceId, path);
  } catch (err) {
    if (err instanceof ApiError && err.code === "too_large") {
      return { path, name, content: "", binary: true, dirty: false, viewer: "hex" };
    }
    throw err;
  }
  if (file.binary) {
    return { path, name, content: "", binary: true, dirty: false, viewer: "hex" };
  }
  const draft = draftForFile(path, file);
  return {
    path,
    name,
    content: draft.content,
    etag: draft.etag,
    binary: false,
    dirty: draft.dirty,
    viewer: "code",
  };
}
