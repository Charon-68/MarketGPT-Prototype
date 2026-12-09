import { AlertOctagon, AlertTriangle, CalendarCheck, CircleAlert, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import type { Severity } from "./types";

/** Status colours are only used for status, and always with an icon and a word. */
export const SEVERITY: Record<Severity, { label: string; icon: LucideIcon; color: string }> = {
  critical: { label: "Critical", icon: AlertOctagon, color: "var(--critical)" },
  high: { label: "High", icon: AlertTriangle, color: "var(--serious)" },
  medium: { label: "Medium", icon: CircleAlert, color: "var(--warning)" },
  info: { label: "Expected", icon: CalendarCheck, color: "var(--muted-foreground)" },
};

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const s = SEVERITY[severity] ?? SEVERITY.medium;
  const Icon = s.icon;
  return (
    <span
      className={cn("text-foreground inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-xs font-medium", className)}
      style={{
        borderColor: `color-mix(in oklch, ${s.color} 40%, transparent)`,
        background: `color-mix(in oklch, ${s.color} 12%, transparent)`,
      }}
    >
      <Icon className="size-3.5" style={{ color: s.color }} aria-hidden />
      {s.label}
    </span>
  );
}
