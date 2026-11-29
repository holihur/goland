import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useBreakpoints } from "./useBreakpoints";

describe("useBreakpoints", () => {
  beforeEach(() => localStorage.clear());

  it("toggles, sorts and persists breakpoints", () => {
    const { result } = renderHook(() => useBreakpoints());
    act(() => result.current.toggleBreakpoint("a.go", 9));
    act(() => result.current.toggleBreakpoint("a.go", 3));
    expect(result.current.breakpoints["a.go"]).toEqual([3, 9]);
    expect(JSON.parse(localStorage.getItem("goland.breakpoints") ?? "{}")).toEqual({ "a.go": [3, 9] });
    act(() => result.current.toggleBreakpoint("a.go", 3));
    expect(result.current.breakpoints["a.go"]).toEqual([9]);
    act(() => result.current.toggleBreakpoint("a.go", 9));
    expect(result.current.breakpoints["a.go"]).toBeUndefined();
  });
});
