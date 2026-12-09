import {
  BellRing,
  Bot,
  FileText,
  FlaskConical,
  LayoutDashboard,
  type LucideIcon,
  Scale,
  Settings,
  ShieldCheck,
  Upload,
} from "lucide-react";

export type NavItem = { title: string; href: string; icon: LucideIcon; description: string; badge?: string };

export const NAV_MAIN: NavItem[] = [
  { title: "Overview", href: "/workspace", icon: LayoutDashboard, description: "KPIs, trends, platforms, campaigns, pacing" },
  { title: "Copilot", href: "/workspace/copilot", icon: Bot, description: "Ask questions; every number verified", badge: "AI" },
  { title: "Alerts", href: "/workspace/alerts", icon: BellRing, description: "Anomalies with root-cause drivers" },
  { title: "Reports", href: "/workspace/reports", icon: FileText, description: "Weekly client report, fact-bound" },
  { title: "Budget advisor", href: "/workspace/advisor", icon: Scale, description: "Where the next rupee should go" },
];

export const NAV_DATA: NavItem[] = [
  { title: "Data quality", href: "/workspace/data-quality", icon: ShieldCheck, description: "Checks, reconciliation, lineage" },
  { title: "Upload", href: "/workspace/upload", icon: Upload, description: "Map any CSV to the common schema" },
  { title: "Evals", href: "/workspace/evals", icon: FlaskConical, description: "How accurate is the AI, measured" },
  { title: "Settings", href: "/workspace/settings", icon: Settings, description: "White-label brand, client portal" },
];
