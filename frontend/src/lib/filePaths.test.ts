import { describe, expect, it } from "vitest";
import { baseName, canMovePath, moveDestination, parentPath, remapPath, remapPathRecord } from "./filePaths";

describe("file path moves", () => {
  it("splits parent and base names", () => {
    expect(parentPath("a/b/c.go")).toBe("a/b");
    expect(parentPath("c.go")).toBe("");
    expect(baseName("a/b/c.go")).toBe("c.go");
    expect(baseName("c.go")).toBe("c.go");
  });

  it("accepts moves into other folders and the root", () => {
    expect(canMovePath("a/file.go", "b")).toBe(true);
    expect(canMovePath("a/file.go", "")).toBe(true);
    expect(canMovePath("a/file.go", "a/b")).toBe(true);
  });

  it("rejects no-op and destructive folder moves", () => {
    expect(canMovePath("a/file.go", "a")).toBe(false);
    expect(canMovePath("a/b", "a/b")).toBe(false);
    expect(canMovePath("a/b", "a/b/c")).toBe(false);
    expect(canMovePath("", "a")).toBe(false);
  });

  it("builds the destination path", () => {
    expect(moveDestination("a/file.go", "b/c")).toBe("b/c/file.go");
    expect(moveDestination("a/file.go", "")).toBe("file.go");
  });

  it("remaps moved paths and their descendants", () => {
    expect(remapPath("a/file.go", "a/file.go", "b/file.go")).toBe("b/file.go");
    expect(remapPath("a/pkg/x.go", "a/pkg", "b/pkg")).toBe("b/pkg/x.go");
    expect(remapPath("a/other.go", "a/pkg", "b/pkg")).toBe("a/other.go");
    expect(remapPathRecord({ "a/pkg/x.go": 1, "a/y.go": 2 }, "a/pkg", "b/pkg")).toEqual({
      "b/pkg/x.go": 1,
      "a/y.go": 2,
    });
  });
});
