import { act, renderHook } from "@testing-library/react";
import type { RefObject } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorTab } from "@/components/ide/EditorGroups";
import { draftKey, readDraft } from "./drafts";
import { useFileRename } from "./useFileRename";

function tab(path: string, dirty = false): EditorTab {
  return { path, name: path.split("/").pop() ?? path, content: "content", binary: false, dirty, viewer: "code" };
}

describe("useFileRename", () => {
  beforeEach(() => localStorage.clear());

  it("remaps open tabs, diagnostics, breakpoints, view state and drafts", () => {
    const tabs = [tab("src/pkg/a.go", true), tab("src/b.go")];
    const tabsRef = { current: tabs } as RefObject<EditorTab[]>;
    const setTabs = vi.fn();
    const setDiagnostics = vi.fn();
    const setBreakpoints = vi.fn();
    const remap = vi.fn();
    const viewStateRef = { current: { "src/pkg/a.go": { line: 7, scrollTop: 20 } } };
    const { result } = renderHook(() =>
      useFileRename({
        userId: "u1",
        workspaceId: "w1",
        tabsRef,
        setTabs,
        setDiagnostics,
        setBreakpoints,
        viewStateRef,
        viewerFor: () => "code",
        remapLayoutPaths: remap,
      }),
    );

    act(() => result.current("src/pkg", "lib/pkg"));
    expect(remap).toHaveBeenCalledWith("src/pkg", "lib/pkg");
    const tabsUpdater = setTabs.mock.calls[0][0] as (current: EditorTab[]) => EditorTab[];
    expect(tabsUpdater(tabs).map((item) => item.path)).toEqual(["lib/pkg/a.go", "src/b.go"]);
    expect(readDraft("u1", "w1", "lib/pkg/a.go")?.content).toBe("content");
    expect(localStorage.getItem(draftKey("u1", "w1", "src/pkg/a.go"))).toBeNull();
    const diagnosticsUpdater = setDiagnostics.mock.calls[0][0] as (current: Record<string, unknown>) => Record<string, unknown>;
    expect(diagnosticsUpdater({ "src/pkg/a.go": [1] })).toEqual({ "lib/pkg/a.go": [1] });
    const breakpointsUpdater = setBreakpoints.mock.calls[0][0] as (current: Record<string, number[]>) => Record<string, number[]>;
    expect(breakpointsUpdater({ "src/pkg/a.go": [3] })).toEqual({ "lib/pkg/a.go": [3] });
    expect(viewStateRef.current).toEqual({ "lib/pkg/a.go": { line: 7, scrollTop: 20 } });

    act(() => result.current("lib/pkg", "lib/pkg"));
    expect(remap).toHaveBeenCalledTimes(1);
  });
});
