import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WorkspacePlugin } from "./plugin-types";
import { useWorkspaceLSP } from "./useWorkspaceLSP";

const fake = vi.hoisted(() => ({
  created: [] as Array<{ args: unknown[]; disposed: boolean; dispose: () => void }>,
}));

vi.mock("./lsp", () => ({
  languageForPath: (path: string) => (path.endsWith(".go") ? "go" : null),
  LSPClient: class {
    args: unknown[];
    disposed = false;
    constructor(...args: unknown[]) {
      this.args = args;
      fake.created.push(this);
    }
    dispose() {
      this.disposed = true;
    }
  },
}));

vi.mock("./plugin-api", () => ({
  pluginLspSocket: (workspaceId: string, pluginId: string, serverId: string) =>
    `ws://plugin/${workspaceId}/${pluginId}/${serverId}`,
}));

const plugin = {
  id: "go-lsp",
  manifest: {
    contributes: {
      languages: [{ id: "go", languageId: "go", extensions: [".go"] }],
    },
  },
} as unknown as WorkspacePlugin;

describe("useWorkspaceLSP", () => {
  it("prefers plugin language servers and disposes them on unmount", () => {
    const onDiagnostics = vi.fn();
    const { result, unmount } = renderHook(() =>
      useWorkspaceLSP({
        workspaceId: "ws1",
        workspaceRoot: "/workspace",
        activePath: "main.go",
        plugins: [plugin],
        onDiagnostics,
      }),
    );
    expect(result.current.lspTargetForPath("main.go")).toEqual({
      key: "plugin:go-lsp:go",
      language: "go",
      socketUrl: "ws://plugin/ws1/go-lsp/go",
    });
    expect(result.current.lspClientForPath("main.go")).toBe(fake.created[0]);
    expect(result.current.lspClients["plugin:go-lsp:go"]).toBe(fake.created[0]);
    unmount();
    expect(fake.created[0].disposed).toBe(true);
  });

  it("falls back to built-in language detection", () => {
    const { result } = renderHook(() =>
      useWorkspaceLSP({
        workspaceId: "ws1",
        workspaceRoot: "/workspace",
        activePath: null,
        plugins: [],
        onDiagnostics: vi.fn(),
      }),
    );
    expect(result.current.lspTargetForPath("main.go")).toEqual({ key: "go", language: "go" });
    expect(result.current.lspTargetForPath("notes.txt")).toBeNull();
  });
});
