import type { TaskInfo, User, Workspace } from "@/lib/types";
import {
  ArrowLeft,
  Bug,
  ChevronDown,
  Command as CommandIcon,
  GitBranch,
  Brain,
  KeyRound,
  Play,
  Search,
  Settings2,
  TerminalSquare,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CommandDescriptor } from "@/lib/commands";
import type { MenuDefinition } from "@/lib/menus";
import type { PluginRunEntry } from "@/lib/usePluginContributions";
import { MenuBar } from "./MenuBar";

export function IdeHeader({
  workspace,
  user,
  tasks,
  pluginRuns,
  onExit,
  onOpenPalette,
  onRunTask,
  onRunPlugin,
  onOpenTerminal,
  onShowDebug,
  onShowSettings,
  onOpenSettings,
  onOpenTokens,
  onOpenByok,
  menus,
  commands,
  shortcuts,
  onRunCommand,
  onOpenManagers,
}: {
  workspace: Workspace;
  user: User;
  tasks: TaskInfo[];
  pluginRuns: PluginRunEntry[];
  onExit: () => void;
  onOpenPalette: () => void;
  onRunTask: (task: TaskInfo) => void;
  onRunPlugin: (entry: PluginRunEntry) => void;
  onOpenTerminal: () => void;
  onShowDebug: () => void;
  onShowSettings: () => void;
  onOpenSettings: () => void;
  onOpenTokens: () => void;
  onOpenByok: () => void;
  menus: MenuDefinition[];
  commands: CommandDescriptor[];
  shortcuts: Record<string, string>;
  onRunCommand: (commandId: string) => void;
  onOpenManagers: () => void;
}) {
  const { t } = useI18n();
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b px-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" onClick={onExit}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("ide.back")}</TooltipContent>
      </Tooltip>
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-xs font-medium">{workspace.name}</span>
        {workspace.source === "git" && workspace.branch && (
          <span className="flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-code text-[9px] text-muted-foreground">
            <GitBranch className="h-2.5 w-2.5" />
            {workspace.branch}
          </span>
        )}
      </div>
      <MenuBar menus={menus} commands={commands} bindings={shortcuts} onRunCommand={onRunCommand} />

      <div className="ml-auto flex items-center gap-1">
        <button
          className="hidden h-7 min-w-[180px] items-center gap-2 rounded-md border bg-background/40 px-2.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent md:flex"
          onClick={() => onOpenPalette()}
        >
          <Search className="h-3 w-3" />
          <span>Search files…</span>
          <kbd className="ml-auto flex items-center gap-0.5 font-code text-[9px]">
            <CommandIcon className="h-2.5 w-2.5" />K
          </kbd>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1 text-[11px]">
              <Play className="h-3.5 w-3.5 text-emerald-400" /> Run
              <ChevronDown className="h-3 w-3 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>Run &amp; test</DropdownMenuLabel>
            {tasks.length === 0 && pluginRuns.length === 0 && (
              <DropdownMenuItem disabled>
                <Play className="h-4 w-4" /> No run targets found
              </DropdownMenuItem>
            )}
            {tasks.map((task) => (
              <DropdownMenuItem key={task.id} onSelect={() => onRunTask(task)}>
                {task.kind === "go" ? (
                  <Play className="h-4 w-4 text-sky-400" />
                ) : (
                  <TerminalSquare className="h-4 w-4 text-amber-300" />
                )}
                <span className="truncate font-code text-[11px]">{task.label}</span>
              </DropdownMenuItem>
            ))}
            {pluginRuns.length > 0 && <DropdownMenuLabel>Plugin run targets</DropdownMenuLabel>}
            {pluginRuns.map((entry) => (
              <DropdownMenuItem key={`${entry.plugin.id}:${entry.run.id}`} onSelect={() => onRunPlugin(entry)}>
                <Play className="h-4 w-4 text-violet-400" />
                <span className="min-w-0">
                  <span className="block truncate text-[11px]">{entry.run.label}</span>
                  <span className="block truncate text-[9px] text-muted-foreground">{entry.plugin.name}{entry.run.group ? ` · ${entry.run.group}` : ""}</span>
                </span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              data-terminal-trigger
              onSelect={() => {
                onOpenTerminal();
              }}
            >
              <TerminalSquare className="h-4 w-4" /> Open terminal
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={onShowDebug}>
              <Bug className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Debug</TooltipContent>
        </Tooltip>
        <div className="mx-1 h-4 w-px bg-border" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="grid h-6 w-6 place-items-center rounded-full bg-sky-500 text-[10px] font-semibold text-white">
              {user.name.slice(0, 1).toUpperCase()}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>
              <div className="text-xs text-foreground">{user.name}</div>
              <div className="mt-0.5 truncate text-[10px] font-normal">{user.email}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenManagers}>
              <CommandIcon className="h-4 w-4" /> Command center
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onShowSettings}>
              <Settings2 className="h-4 w-4" /> Workspace info
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onOpenSettings}>
              <Settings2 className="h-4 w-4" /> {t("settings.open")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onOpenTokens}>
              <KeyRound className="h-4 w-4" /> API tokens
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onOpenByok}>
              <Brain className="h-4 w-4" /> AI provider keys
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onExit}>
              <ArrowLeft className="h-4 w-4" /> All workspaces
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
