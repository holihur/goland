import {
  Bot,
  Box,
  Boxes,
  Brain,
  Braces,
  Container,
  Database,
  FileJson,
  GitBranch,
  Globe,
  Layers3,
  Leaf,
  Network,
  Package,
  Puzzle,
  Server,
  Sparkles,
  Table2,
  Terminal,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  bot: Bot,
  box: Box,
  boxes: Boxes,
  brain: Brain,
  braces: Braces,
  container: Container,
  database: Database,
  "file-json": FileJson,
  git: GitBranch,
  globe: Globe,
  layers: Layers3,
  leaf: Leaf,
  network: Network,
  package: Package,
  server: Server,
  sparkles: Sparkles,
  table: Table2,
  terminal: Terminal,
};

export function pluginIcon(name: string | undefined, className = "h-3.5 w-3.5") {
  const Icon = (name && ICONS[name]) || Puzzle;
  return <Icon className={className} />;
}
