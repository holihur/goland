import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MAX_GROUPS,
  activePathOf,
  assignTab,
  closeGroup,
  defaultLayout,
  groupIds,
  isNarrowViewport,
  loadLayout,
  moveTab,
  nextGroupId,
  remapLayoutPaths as remapLayout,
  saveLayout,
  setGroupActivePath,
  splitGroup,
  unassignTab,
  updateBottom,
  updateSidebar,
  activeGroupIdOf,
  type BottomView,
  type LayoutState,
  type SideView,
  type SplitDirection,
} from "./layout";

function currentViewport() {
  if (typeof window === "undefined") return { width: 1280, height: 800 };
  return { width: window.innerWidth, height: window.innerHeight };
}

function storage() {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Owns the layout state for one user/workspace: restores from localStorage,
 * persists every change, tracks viewport size and exposes layout actions.
 */
export function useIdeLayout(userId: string, workspaceId: string) {
  const initialViewport = useRef(currentViewport());
  const [layout, setLayout] = useState<LayoutState>(() => {
    const restored = loadLayout(storage(), userId, workspaceId, initialViewport.current.height);
    if (isNarrowViewport(initialViewport.current.width)) {
      return { ...restored, sidebarOpen: false, bottomOpen: false };
    }
    return restored;
  });
  const [viewport, setViewport] = useState(initialViewport.current);
  const [restoredPaths] = useState(() => groupIds(layout).flatMap((id) => layout.groups[id]?.paths ?? []));

  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  useEffect(() => {
    // Debounce so dragging a splitter does not hit localStorage on every frame.
    const timer = window.setTimeout(() => saveLayout(storage(), userId, workspaceId, layout), 80);
    return () => window.clearTimeout(timer);
  }, [layout, userId, workspaceId]);

  useEffect(() => {
    const flush = () => saveLayout(storage(), userId, workspaceId, layoutRef.current);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [userId, workspaceId]);

  useEffect(() => {
    let frame = 0;
    let pending: { width: number; height: number } | null = null;
    const apply = () => {
      frame = 0;
      if (!pending) return;
      const next = pending;
      pending = null;
      setLayout((current) => updateBottom(current, {}, next.height));
    };
    const onResize = () => {
      pending = currentViewport();
      setViewport(pending);
      if (frame === 0) frame = window.requestAnimationFrame(apply);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const setSidebarWidth = useCallback((width: number) => {
    setLayout((current) => updateSidebar(current, { sidebarWidth: width }));
  }, []);

  const setSidebarOpen = useCallback((open: boolean) => {
    setLayout((current) => updateSidebar(current, { sidebarOpen: open }));
  }, []);

  const setSidebarHeight = useCallback((height: number) => {
    setLayout((current) => updateSidebar(current, { sidebarHeight: height }));
  }, []);

  const setSidebarPosition = useCallback((position: "left" | "bottom" | "right") => {
    setLayout((current) => updateSidebar(current, { sidebarPosition: position }));
  }, []);

  const toggleSidebarPosition = useCallback(() => {
    setLayout((current) =>
      updateSidebar(current, { sidebarPosition: current.sidebarPosition === "right" ? "left" : "right" }),
    );
  }, []);

  const toggleSidebar = useCallback(() => {
    setLayout((current) => updateSidebar(current, { sidebarOpen: !current.sidebarOpen }));
  }, []);

  const setSideView = useCallback((view: SideView) => {
    setLayout((current) => updateSidebar(current, { sideView: view, sidebarOpen: true }));
  }, []);

  const setBottomView = useCallback((view: BottomView) => {
    setLayout((current) => updateBottom(current, { bottomView: view }, currentViewport().height));
  }, []);

  const setBottomOpen = useCallback((open: boolean) => {
    setLayout((current) => updateBottom(current, { bottomOpen: open }, currentViewport().height));
  }, []);

  const setBottomMaximized = useCallback((maximized: boolean) => {
    setLayout((current) => updateBottom(current, { bottomMaximized: maximized }, currentViewport().height));
  }, []);

  const setBottomHeight = useCallback((height: number) => {
    setLayout((current) => updateBottom(current, { bottomHeight: height }, currentViewport().height));
  }, []);

  const openBottom = useCallback(
    (view: BottomView) => {
      setLayout((current) => updateBottom(current, { bottomOpen: true, bottomView: view }, currentViewport().height));
    },
    [],
  );

  const toggleBottom = useCallback((view?: BottomView) => {
    setLayout((current) => {
      if (view && current.bottomView !== view) {
        return updateBottom(current, { bottomOpen: true, bottomView: view }, currentViewport().height);
      }
      return updateBottom(current, { bottomOpen: !current.bottomOpen }, currentViewport().height);
    });
  }, []);

  const addTab = useCallback((path: string) => {
    setLayout((current) => assignTab(current, path));
  }, []);

  const removeTab = useCallback((path: string) => {
    setLayout((current) => unassignTab(current, path));
  }, []);

  const selectTab = useCallback((groupId: string, path: string) => {
    setLayout((current) => setGroupActivePath(current, groupId, path));
  }, []);

  const focusGroup = useCallback((groupId: string) => {
    setLayout((current) => ({ ...current, activeGroupId: groupId }));
  }, []);

  const moveTabToGroup = useCallback((path: string, groupId: string, index?: number) => {
    setLayout((current) => moveTab(current, path, groupId, index));
  }, []);

  const split = useCallback((direction: SplitDirection) => {
    setLayout((current) => {
      if (groupIds(current).length >= MAX_GROUPS) return current;
      return splitGroup(current, direction, nextGroupId(current));
    });
  }, []);

  const closeEditorGroup = useCallback((groupId: string) => {
    setLayout((current) => closeGroup(current, groupId));
  }, []);

  const remapLayoutPaths = useCallback((from: string, to: string) => {
    setLayout((current) => remapLayout(current, from, to));
  }, []);

  const reset = useCallback((paths: string[], activePath?: string) => {
    setLayout(() => {
      let next = defaultLayout();
      for (const path of paths) next = assignTab(next, path);
      if (activePath && groupOfPathSafe(next, activePath)) next = setGroupActivePath(next, activeGroupIdOf(next), activePath);
      return next;
    });
  }, []);

  const compact = isNarrowViewport(viewport.width);

  useEffect(() => {
    if (!compact) return;
    setLayout((current) =>
      current.sidebarOpen || current.bottomOpen ? { ...current, sidebarOpen: false, bottomOpen: false } : current,
    );
  }, [compact]);

  // Keep the sidebar from squeezing the editor below a usable width.
  const sidebarMax = Math.max(180, Math.min(600, viewport.width - 260));

  const previousView = useRef(layout.sideView);
  useEffect(() => {
    const changed = previousView.current !== layout.sideView;
    previousView.current = layout.sideView;
    if (!changed || compact || !layout.sideView.startsWith("plugin:")) return;
    // Give plugin consoles room on first open, but keep user resizing intact.
    if (layout.sidebarPosition === "bottom") {
      if (layout.sidebarHeight < 300) setSidebarHeight(340);
    } else if (layout.sidebarWidth < 420) {
      setSidebarWidth(Math.min(460, sidebarMax));
    }
  }, [compact, layout.sideView, layout.sidebarPosition, layout.sidebarWidth, layout.sidebarHeight, sidebarMax, setSidebarWidth, setSidebarHeight]);

  const actions = useMemo(
    () => ({
      setSidebarWidth,
      setSidebarHeight,
      setSidebarOpen,
      setSidebarPosition,
      toggleSidebarPosition,
      toggleSidebar,
      setSideView,
      setBottomView,
      setBottomOpen,
      setBottomMaximized,
      setBottomHeight,
      openBottom,
      toggleBottom,
      assignTab: addTab,
      unassignTab: removeTab,
      selectTab,
      focusGroup,
      moveTabToGroup,
      split,
      closeEditorGroup,
      remapLayoutPaths,
      reset,
    }),
    [
      setSidebarWidth,
      setSidebarHeight,
      setSidebarOpen,
      setSidebarPosition,
      toggleSidebarPosition,
      toggleSidebar,
      setSideView,
      setBottomView,
      setBottomOpen,
      setBottomMaximized,
      setBottomHeight,
      openBottom,
      toggleBottom,
      addTab,
      removeTab,
      selectTab,
      focusGroup,
      moveTabToGroup,
      split,
      closeEditorGroup,
      remapLayoutPaths,
      reset,
    ],
  );

  return {
    layout,
    viewport,
    compact,
    sidebarRight: layout.sidebarPosition === "right",
    sidebarBottom: layout.sidebarPosition === "bottom",
    sidebarMax,
    maxSidebarHeight: Math.max(120, Math.round(viewport.height * 0.65)),
    maxBottomHeight: Math.max(120, Math.round(viewport.height * 0.7)),
    restoredPaths,
    activePath: activePathOf(layout),
    ...actions,
  };
}

function groupOfPathSafe(layout: LayoutState, path: string): boolean {
  return Object.values(layout.groups).some((group) => group.paths.includes(path));
}
