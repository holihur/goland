import { lazy, Suspense, useState } from "react";
import { PackagePlus, Puzzle, RefreshCw, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PluginSettingsSection } from "./PluginSettingsSection";

const AdminPluginsDialog = lazy(() =>
  import("./AdminPluginsDialog").then((module) => ({ default: module.AdminPluginsDialog })),
);

export function PluginsPanel({ workspaceId, isAdmin }: { workspaceId: string; isAdmin: boolean }) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [adminOpen, setAdminOpen] = useState(false);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center justify-between border-b px-3">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          <Puzzle className="h-3 w-3" /> Plugins
        </span>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon-sm"
            title="Refresh plugins"
            aria-label="Refresh plugins"
            onClick={() => setRefreshKey((value) => value + 1)}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          {isAdmin && (
            <Button
              variant="ghost"
              size="icon-sm"
              title="Manage installed packages"
              aria-label="Manage installed packages"
              onClick={() => setAdminOpen(true)}
            >
              <PackagePlus className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 pb-8">
        <div className="mb-3 flex items-start gap-2 rounded-md border bg-background/40 px-2.5 py-2 text-[10px] leading-4 text-muted-foreground">
          <Settings2 className="mt-0.5 h-3 w-3 shrink-0" />
          <span>Enable plugins for this workspace and edit their settings. Package installation is managed by administrators.</span>
        </div>
        <PluginSettingsSection key={refreshKey} workspaceId={workspaceId} showHeading={false} />
      </div>
      {isAdmin && adminOpen && (
        <Suspense fallback={null}>
          <AdminPluginsDialog
            open
            onOpenChange={(open) => {
              setAdminOpen(open);
              if (!open) setRefreshKey((value) => value + 1);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
