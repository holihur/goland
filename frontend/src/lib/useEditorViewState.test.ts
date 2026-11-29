import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useEditorViewState } from "./useEditorViewState";

describe("useEditorViewState", () => {
  it("stores cursor and scroll state per path and emits active cursor events", () => {
    const setLine = vi.fn();
    const setColumn = vi.fn();
    const events: Array<{ path: string; line: number; column: number }> = [];
    const onCursor = (event: Event) => events.push((event as CustomEvent).detail);
    window.addEventListener("goland:cursor-changed", onCursor);
    const { result, rerender } = renderHook(
      ({ path }) => useEditorViewState(path, setLine, setColumn),
      { initialProps: { path: "a.go" } },
    );

    act(() => result.current.rememberCursor("a.go", 4, 2));
    act(() => result.current.rememberScroll("a.go", 180));
    expect(result.current.viewStateRef.current["a.go"]).toEqual({ line: 4, scrollTop: 180 });
    expect(setLine).toHaveBeenCalledWith(4);
    expect(setColumn).toHaveBeenCalledWith(2);
    expect(events).toContainEqual({ path: "a.go", line: 4, column: 2 });

    rerender({ path: "b.go" });
    act(() => result.current.rememberCursor("b.go", 9, 3));
    expect(result.current.viewStateRef.current["b.go"]).toEqual({ line: 9, scrollTop: 0 });
    expect(setLine).toHaveBeenCalledTimes(2);
    window.removeEventListener("goland:cursor-changed", onCursor);
  });
});
