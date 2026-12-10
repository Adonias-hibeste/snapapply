import {
  AudioLines,
  BellRing,
  ChartColumn,
  Library,
  Settings,
  SquareKanban,
  type LucideIcon,
} from "lucide-react";

export interface Screen {
  href: string;
  label: string;
  icon: LucideIcon;
  // Shown as a bottom tab on phones; the rest sit under "More".
  tab: boolean;
}

export const SCREENS: Screen[] = [
  { href: "/app", label: "Tracker", icon: SquareKanban, tab: true },
  { href: "/app/follow-ups", label: "Follow-ups", icon: BellRing, tab: true },
  { href: "/app/library", label: "Library", icon: Library, tab: true },
  { href: "/app/voice", label: "Voice", icon: AudioLines, tab: false },
  { href: "/app/stats", label: "Stats", icon: ChartColumn, tab: false },
  { href: "/app/settings", label: "Settings", icon: Settings, tab: false },
];

// An application's page and a new job belong to the tracker.
export const isActive = (screen: Screen, path: string) =>
  screen.href === "/app"
    ? path === "/app" || path.startsWith("/app/applications/") || path.startsWith("/app/jobs/")
    : path.startsWith(screen.href);
