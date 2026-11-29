import { useEffect, useState } from "react";
import {
  ChevronRight,
  ChevronsDownUp,
  Clipboard,
  Copy,
  Download,
  Eye,
  EyeOff,
  File,
  FileCode2,
  FileImage,
  FileJson,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { baseName, canMovePath, moveDestination, parentPath } from "@/lib/filePaths";
import { isHiddenPath } from "@/lib/hiddenFiles";
import { useHiddenFiles } from "@/lib/useHiddenFiles";
import type { Entry } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { PromptDialog, type PromptState } from "@/components/PromptDialog";

function FileIcon({ name, className }: { name: string; className?: string }) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".go")) return <FileCode2 className={cn("text-sky-400", className)} />;
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return <FileCode2 className={cn("text-blue-400", className)} />;
  if (lower.endsWith(".js") || lower.endsWith(".jsx")) return <FileCode2 className={cn("text-yellow-300", className)} />;
  if (lower.endsWith(".json")) return <FileJson className={cn("text-amber-300", className)} />;
  if (lower.endsWith(".md")) return <FileText className={cn("text-muted-foreground", className)} />;
  if (/\.(png|jpe?g|gif|webp|bmp|ico|svg|avif|tiff?)$/.test(lower)) return <FileImage className={cn("text-emerald-400", className)} />;
  if (lower.endsWith(".pdf")) return <FileText className={cn("text-red-400", className)} />;
  return <File className={cn("text-muted-foreground", className)} />;
}

function joinPath(base: string, name: string) {
  return base ? `${base}/${name}` : name;
}

async function copyText(value: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export function FileExplorer({
  workspaceId,
  userId,
  refreshKey,
  onOpenFile,
  onChanged,
  onRenamed,
}: {
  workspaceId: string;
  userId: string;
  refreshKey: number;
  onOpenFile: (path: string) => void;
  onChanged: () => void;
  onRenamed?: (from: string, to: string) => void;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [localRefresh, setLocalRefresh] = useState(0);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [dragPath, setDragPath] = useState("");
  const [dropTarget, setDropTarget] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [treeEpoch, setTreeEpoch] = useState(0);
  const hiddenFiles = useHiddenFiles(userId);
  const hiddenPatterns = showHidden ? [] : hiddenFiles.patterns;
  const visibleEntries = entries.filter((entry) => !isHiddenPath(entry.path, hiddenPatterns));
  const rootDroppable = canMovePath(dragPath, "");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .tree(workspaceId)
      .then((result) => {
        if (!alive) return;
        setEntries(result.entries);
        setError("");
      })
      .catch((err) => alive && setError(err instanceof ApiError ? err.message : "Could not load files"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [workspaceId, refreshKey, localRefresh]);

  const refresh = () => {
    setLocalRefresh((value) => value + 1);
    onChanged();
  };

  const moveEntry = async (source: string, targetDir: string) => {
    if (!canMovePath(source, targetDir)) {
      setDragPath("");
      setDropTarget("");
      return;
    }
    const name = baseName(source);
    const destination = moveDestination(source, targetDir);
    try {
      await api.renameEntry(workspaceId, source, destination);
      onRenamed?.(source, destination);
      toast.success(`Moved ${name} to ${targetDir || "workspace root"}`);
      refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast.error(`An item named “${name}” already exists in ${targetDir || "the workspace root"}.`);
      } else {
        toast.error(err instanceof ApiError ? err.message : `Could not move ${name}`);
      }
    } finally {
      setDragPath("");
      setDropTarget("");
    }
  };

  const promptCreate = (base: string, kind: "file" | "dir") => {
    setPrompt({
      title: kind === "file" ? "New file" : "New folder",
      description: base ? `Create inside ${base}` : "Create at the workspace root",
      label: kind === "file" ? "File path" : "Folder path",
      placeholder: kind === "file" ? "internal/server.go" : "internal",
      confirmLabel: "Create",
      onSubmit: async (value) => {
        const target = joinPath(base, value);
        await api.createEntry(workspaceId, target, kind);
        refresh();
        if (kind === "file") onOpenFile(target);
      },
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center justify-between border-b px-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Explorer</span>
        <div className="flex items-center">
          <Button variant="ghost" size="icon-sm" title="New file" onClick={() => promptCreate("", "file")}>
            <FilePlus2 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon-sm" title="New folder" onClick={() => promptCreate("", "dir")}>
            <FolderPlus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={showHidden ? "Hide ignored files" : "Show ignored files"}
            aria-label={showHidden ? "Hide ignored files" : "Show ignored files"}
            onClick={() => setShowHidden((value) => !value)}
          >
            {showHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </Button>
          <Button variant="ghost" size="icon-sm" title="Refresh" onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" title="More explorer actions" aria-label="More explorer actions">
                <MoreHorizontal className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => promptCreate("", "file")}>
                <FilePlus2 className="h-4 w-4" /> New file at root
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => promptCreate("", "dir")}>
                <FolderPlus className="h-4 w-4" /> New folder at root
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setShowHidden((value) => !value)}>
                {showHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showHidden ? "Hide ignored files" : "Show ignored files"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setTreeEpoch((value) => value + 1)}>
                <ChevronsDownUp className="h-4 w-4" /> Collapse all
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={refresh}>
                <RefreshCw className="h-4 w-4" /> Refresh
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              "min-h-0 flex-1 overflow-auto py-1 transition-colors",
              rootDroppable && !dropTarget && "bg-primary/[0.04] ring-2 ring-inset ring-primary/25",
            )}
            onDragOver={(event) => {
              if (!dragPath) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = rootDroppable ? "move" : "none";
              setDropTarget("");
            }}
            onDrop={(event) => {
              if (!dragPath) return;
              event.preventDefault();
              if (!rootDroppable) return;
              const source = event.dataTransfer.getData("application/x-goland-path") || dragPath;
              if (source) void moveEntry(source, "");
            }}
          >
            {loading && <div className="px-3 py-2 text-xs text-muted-foreground">Loading files…</div>}
            {error && <div className="px-3 py-2 text-xs text-red-300">{error}</div>}
            {!loading &&
              visibleEntries.map((entry) => (
                <TreeNode
                  key={`${entry.path}:${treeEpoch}`}
                  entry={entry}
                  depth={0}
                  workspaceId={workspaceId}
                  refreshKey={refreshKey + localRefresh}
                  onOpenFile={onOpenFile}
                  onRefresh={refresh}
                  onPrompt={setPrompt}
                  onRenamed={onRenamed}
                  draggingPath={dragPath}
                  dropTarget={dropTarget}
                  onDragStartPath={setDragPath}
                  onDragEnd={() => {
                    setDragPath("");
                    setDropTarget("");
                  }}
                  onDragTarget={setDropTarget}
                  onMove={moveEntry}
                  hiddenPatterns={hiddenPatterns}
                />
              ))}
            {!loading && !error && entries.length === 0 && (
              <div className="px-3 py-4 text-xs text-muted-foreground">This workspace is empty.</div>
            )}
            {!loading && !error && entries.length > 0 && visibleEntries.length === 0 && (
              <div className="px-3 py-4 text-xs text-muted-foreground">
                All files are hidden by your patterns. Use the eye button to show them.
              </div>
            )}
            {dragPath && (
              <div className="pointer-events-none mx-2 mt-3 flex items-center gap-2 rounded-md border border-dashed border-primary/30 bg-primary/[0.03] px-2.5 py-2 text-[10px] text-muted-foreground">
                <FolderInput className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                Drop on a folder to move it there.
              </div>
            )}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-44">
          <ContextMenuLabel>Workspace</ContextMenuLabel>
          <ContextMenuItem onSelect={() => promptCreate("", "file")}>
            <FilePlus2 /> New file
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => promptCreate("", "dir")}>
            <FolderPlus /> New folder
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => setShowHidden((value) => !value)}>
            {showHidden ? <EyeOff /> : <Eye />} {showHidden ? "Hide ignored files" : "Show ignored files"}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => setTreeEpoch((value) => value + 1)}>
            <ChevronsDownUp /> Collapse all
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={refresh}>
            <RefreshCw /> Refresh
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      <PromptDialog state={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}

function TreeNode({
  entry,
  depth,
  workspaceId,
  refreshKey,
  onOpenFile,
  onRefresh,
  onPrompt,
  onRenamed,
  draggingPath,
  dropTarget,
  onDragStartPath,
  onDragEnd,
  onDragTarget,
  onMove,
  hiddenPatterns,
}: {
  entry: Entry;
  depth: number;
  workspaceId: string;
  refreshKey: number;
  onOpenFile: (path: string) => void;
  onRefresh: () => void;
  onPrompt: (state: PromptState) => void;
  onRenamed?: (from: string, to: string) => void;
  draggingPath: string;
  dropTarget: string;
  onDragStartPath: (path: string) => void;
  onDragEnd: () => void;
  onDragTarget: (path: string) => void;
  onMove: (source: string, targetDir: string) => Promise<void>;
  hiddenPatterns: string[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!expanded) return;
    let alive = true;
    setLoading(true);
    api
      .tree(workspaceId, entry.path)
      .then((result) => {
        if (!alive) return;
        setChildren(result.entries);
        setError("");
      })
      .catch((err) => alive && setError(err instanceof ApiError ? err.message : "Could not load folder"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [expanded, workspaceId, entry.path, refreshKey]);

  const create = (kind: "file" | "dir", base = entry.path) => {
    onPrompt({
      title: kind === "file" ? "New file" : "New folder",
      description: `Create inside ${base || "workspace root"}`,
      label: kind === "file" ? "File path" : "Folder path",
      placeholder: kind === "file" ? "handler.go" : "handlers",
      confirmLabel: "Create",
      onSubmit: async (value) => {
        const target = joinPath(base, value);
        await api.createEntry(workspaceId, target, kind);
        if (base === entry.path && entry.type === "dir") setExpanded(true);
        onRefresh();
        if (kind === "file") onOpenFile(target);
      },
    });
  };

  const rename = () => {
    const name = entry.name;
    onPrompt({
      title: "Rename",
      description: entry.path,
      label: "New name or path",
      initial: name,
      confirmLabel: "Rename",
      onSubmit: async (value) => {
        const target = joinPath(parentPath(entry.path), value);
        await api.renameEntry(workspaceId, entry.path, target);
        onRenamed?.(entry.path, target);
        onRefresh();
      },
    });
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${entry.path}?${entry.type === "dir" ? " The entire folder will be removed." : ""}`)) {
      return;
    }
    try {
      await api.deleteEntry(workspaceId, entry.path, entry.type === "dir");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Could not delete ${entry.name}`);
    }
  };

  const copyPath = async () => {
    if (await copyText(entry.path)) toast.success("Path copied");
    else toast.error("Could not copy the path");
  };

  const copyName = async () => {
    if (await copyText(entry.name)) toast.success("Name copied");
    else toast.error("Could not copy the name");
  };

  const isDir = entry.type === "dir";
  const downloadHref = api.rawFileUrl(workspaceId, entry.path);
  const visibleChildren = children.filter((child) => !isHiddenPath(child.path, hiddenPatterns));
  const droppable = isDir && canMovePath(draggingPath, entry.path);
  return (
    <div>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              "group flex h-6 cursor-pointer items-center gap-1 pr-1 text-[12px] text-muted-foreground hover:bg-accent/60 data-[state=open]:bg-accent/70",
              draggingPath === entry.path && "opacity-40",
              droppable && dropTarget === entry.path && "bg-primary/15 ring-1 ring-inset ring-primary/40",
            )}
            style={{ paddingLeft: depth * 12 + 6 }}
            draggable
            onClick={() => (isDir ? setExpanded((value) => !value) : onOpenFile(entry.path))}
            onContextMenu={(event) => event.stopPropagation()}
            onDragStart={(event) => {
              event.stopPropagation();
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("application/x-goland-path", entry.path);
              event.dataTransfer.setData("text/plain", entry.path);
              onDragStartPath(entry.path);
            }}
            onDragEnd={onDragEnd}
            onDragOver={(event) => {
              if (!draggingPath) return;
              event.preventDefault();
              event.stopPropagation();
              if (droppable) {
                event.dataTransfer.dropEffect = "move";
                onDragTarget(entry.path);
              } else {
                event.dataTransfer.dropEffect = "none";
                onDragTarget("");
              }
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dropTarget === entry.path) {
                onDragTarget("");
              }
            }}
            onDrop={(event) => {
              if (!draggingPath) return;
              event.preventDefault();
              event.stopPropagation();
              if (droppable) void onMove(draggingPath, entry.path);
              else onDragTarget("");
            }}
          >
        {isDir ? (
          <>
            <ChevronRight className={cn("h-3 w-3 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} />
            {expanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-amber-300/80" />
            )}
          </>
        ) : (
          <>
            <span className="w-3 shrink-0" />
            <FileIcon name={entry.name} className="h-3.5 w-3.5 shrink-0" />
          </>
        )}
        <span className="truncate">{entry.name}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-0 hover:bg-background focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
              title={`Actions for ${entry.name}`}
              aria-label={`Actions for ${entry.name}`}
              onClick={(event) => event.stopPropagation()}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52" onClick={(event) => event.stopPropagation()}>
            {isDir ? (
              <>
                <DropdownMenuItem onSelect={() => create("file")}>
                  <FilePlus2 className="h-4 w-4" /> New file
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => create("dir")}>
                  <FolderPlus className="h-4 w-4" /> New folder
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setExpanded((value) => !value)}>
                  <ChevronRight className="h-4 w-4" /> {expanded ? "Collapse folder" : "Expand folder"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            ) : (
              <>
                <DropdownMenuItem onSelect={() => onOpenFile(entry.path)}>
                  <FileCode2 className="h-4 w-4" /> Open
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={downloadHref} download={entry.name} onClick={(event) => event.stopPropagation()}>
                    <Download className="h-4 w-4" /> Download
                  </a>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => create("file", parentPath(entry.path))}>
                  <FilePlus2 className="h-4 w-4" /> New file here
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => create("dir", parentPath(entry.path))}>
                  <FolderPlus className="h-4 w-4" /> New folder here
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onSelect={rename}>
              <Pencil className="h-4 w-4" /> Rename…
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void copyPath()}>
              <Clipboard className="h-4 w-4" /> Copy path
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void copyName()}>
              <Copy className="h-4 w-4" /> Copy name
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-red-400" onSelect={() => void remove()}>
              <Trash2 className="h-4 w-4" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-48" onClick={(event) => event.stopPropagation()}>
          <ContextMenuLabel className="max-w-44 truncate normal-case tracking-normal">{entry.name}</ContextMenuLabel>
          {isDir ? (
            <>
              <ContextMenuItem onSelect={() => create("file")}>
                <FilePlus2 /> New file
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => create("dir")}>
                <FolderPlus /> New folder
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setExpanded((value) => !value)}>
                <ChevronRight /> {expanded ? "Collapse folder" : "Expand folder"}
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : (
            <>
              <ContextMenuItem onSelect={() => onOpenFile(entry.path)}>
                <FileCode2 /> Open
              </ContextMenuItem>
              <ContextMenuItem asChild>
                <a href={downloadHref} download={entry.name} onClick={(event) => event.stopPropagation()}>
                  <Download /> Download
                </a>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => create("file", parentPath(entry.path))}>
                <FilePlus2 /> New file here
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => create("dir", parentPath(entry.path))}>
                <FolderPlus /> New folder here
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          )}
          <ContextMenuItem onSelect={rename}>
            <Pencil /> Rename…
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void copyPath()}>
            <Clipboard /> Copy path
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void copyName()}>
            <Copy /> Copy name
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem className="text-red-400" onSelect={() => void remove()}>
            <Trash2 /> Delete
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {isDir && expanded && (
        <div>
          {loading && (
            <div className="py-1 text-[11px] text-muted-foreground" style={{ paddingLeft: depth * 12 + 27 }}>
              Loading…
            </div>
          )}
          {error && (
            <div className="py-1 text-[11px] text-red-300" style={{ paddingLeft: depth * 12 + 27 }}>
              {error}
            </div>
          )}
          {visibleChildren.map((child) => (
            <TreeNode
              key={child.path}
              entry={child}
              depth={depth + 1}
              workspaceId={workspaceId}
              refreshKey={refreshKey}
              onOpenFile={onOpenFile}
              onRefresh={onRefresh}
              onPrompt={onPrompt}
              onRenamed={onRenamed}
              draggingPath={draggingPath}
              dropTarget={dropTarget}
              onDragStartPath={onDragStartPath}
              onDragEnd={onDragEnd}
              onDragTarget={onDragTarget}
              onMove={onMove}
              hiddenPatterns={hiddenPatterns}
            />
          ))}
          {!loading && !error && children.length === 0 && (
            <div className="py-1 text-[11px] text-muted-foreground" style={{ paddingLeft: depth * 12 + 27 }}>
              Empty
            </div>
          )}
          {!loading && !error && children.length > 0 && visibleChildren.length === 0 && (
            <div className="py-1 text-[11px] text-muted-foreground" style={{ paddingLeft: depth * 12 + 27 }}>
              All entries hidden
            </div>
          )}
        </div>
      )}
    </div>
  );
}
