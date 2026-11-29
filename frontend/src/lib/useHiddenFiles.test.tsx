import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useHiddenFiles } from "./useHiddenFiles";

const loadUserPreferences = vi.fn();
const updateUserPreference = vi.fn();
vi.mock("./preferences", () => ({
  loadUserPreferences: (...args: unknown[]) => loadUserPreferences(...args),
  updateUserPreference: (...args: unknown[]) => updateUserPreference(...args),
}));

describe("useHiddenFiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    loadUserPreferences.mockResolvedValue({ hiddenFiles: ["*.log"] });
  });

  it("hydrates from preferences and manages normalized patterns", async () => {
    const { result } = renderHook(() => useHiddenFiles("u1"));
    await waitFor(() => expect(result.current.patterns).toEqual(["*.log"]));
    act(() => expect(result.current.addPattern("node_modules/")).toBe(true));
    expect(result.current.patterns).toEqual(["*.log", "node_modules"]);
    act(() => expect(result.current.addPattern("bad\npattern")).toBe(false));
    act(() => expect(result.current.addPattern("*.log")).toBe(true));
    act(() => result.current.removePattern("*.log"));
    expect(result.current.patterns).toEqual(["node_modules"]);
    act(() => result.current.resetPatterns());
    expect(result.current.patterns).toEqual([]);
    await waitFor(() => expect(updateUserPreference).toHaveBeenCalledWith("u1", "hiddenFiles", []));
  });
});
