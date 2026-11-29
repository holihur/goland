import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { useFileSave } from "./useFileSave";
import type { EditorTab } from "@/components/ide/EditorGroups";

function tab(overrides: Partial<EditorTab> = {}): EditorTab {
  return {
    path: "main.go",
    name: "main.go",
    content: "package main\n",
    etag: "old",
    binary: false,
    dirty: true,
    ...overrides,
  };
}

describe("useFileSave", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("saves a dirty tab with its etag and clears the dirty flag", async () => {
    const current = tab();
    const setTabs = vi.fn();
    const onSaved = vi.fn();
    vi.spyOn(api, "writeFile").mockResolvedValue({
      path: current.path, content: current.content, etag: "new", size: 13, modifiedAt: "", binary: false,
    });
    const { result } = renderHook(() =>
      useFileSave({
        workspaceId: "ws1",
        userId: "u1",
        tabs: [current],
        setTabs,
        lspClientForPath: () => null,
        onSaved,
      }),
    );
    await act(async () => result.current.saveTab(current.path));
    expect(api.writeFile).toHaveBeenCalledWith("ws1", "main.go", current.content, "old");
    const update = setTabs.mock.calls[0][0] as (tabs: EditorTab[]) => EditorTab[];
    const next = update([current]);
    expect(next[0]).toMatchObject({ dirty: false, etag: "new" });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(result.current.saving).toBe("");
  });

  it("does nothing for binary or missing tabs", async () => {
    const write = vi.spyOn(api, "writeFile");
    const { result } = renderHook(() =>
      useFileSave({
        workspaceId: "ws1",
        userId: "u1",
        tabs: [tab({ binary: true })],
        setTabs: vi.fn(),
        lspClientForPath: () => null,
        onSaved: vi.fn(),
      }),
    );
    await act(async () => result.current.saveTab("main.go"));
    await act(async () => result.current.saveTab("missing.go"));
    expect(write).not.toHaveBeenCalled();
  });
});
