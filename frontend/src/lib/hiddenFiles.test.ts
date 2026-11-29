import { describe, expect, it } from "vitest";
import { isHiddenPath, normalizeHiddenPattern, normalizeHiddenPatterns } from "./hiddenFiles";

describe("hidden file patterns", () => {
  it("normalizes patterns and drops invalid entries", () => {
    expect(normalizeHiddenPattern("./dist/")).toBe("dist");
    expect(normalizeHiddenPattern("  *.log  ")).toBe("*.log");
    expect(normalizeHiddenPattern("a\\b")).toBe("a/b");
    expect(normalizeHiddenPattern("")).toBeNull();
    expect(normalizeHiddenPattern("bad\npattern")).toBeNull();
    expect(normalizeHiddenPatterns(["*.log", "*.log", 3, " node_modules/ ", ""])).toEqual(["*.log", "node_modules"]);
  });

  it("matches basenames with wildcards", () => {
    expect(isHiddenPath("logs/app.log", ["*.log"])).toBe(true);
    expect(isHiddenPath("node_modules/pkg/index.js", ["node_modules"])).toBe(true);
    expect(isHiddenPath("src/main.go", ["*.log", "node_modules"])).toBe(false);
    expect(isHiddenPath(".env.local", [".env*"])).toBe(true);
  });

  it("matches workspace-relative paths when a slash is present", () => {
    expect(isHiddenPath("dist/assets/app.js", ["dist/**"])).toBe(true);
    expect(isHiddenPath("dist", ["dist/**"])).toBe(true);
    expect(isHiddenPath("src/generated/api.ts", ["**/generated/**"])).toBe(true);
    expect(isHiddenPath("src/main.go", ["dist/**"])).toBe(false);
  });
});
