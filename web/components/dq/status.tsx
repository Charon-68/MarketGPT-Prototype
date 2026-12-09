import { CheckCircle2, CircleAlert, Info, TriangleAlert, XCircle, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Status chips. Status colours (good / warning / critical) are only ever used for
 * status, and always together with an icon and a text label, never colour alone.
 */
export type StatusTone = "pass" | "error" | "warn" | "info" | "miss" | "neutral";

const TONES: Record<StatusTone, { icon: LucideIcon; className: string; label: string }> = {
  pass: {
    icon: CheckCircle2,
    label: "Pass",
    className: "bg-[color-mix(in_oklch,var(--good)_13%,transparent)] text-[var(--good-text)] ring-[color-mix(in_oklch,var(--good)_28%,transparent)]",
  },
  error: {
    icon: XCircle,
    label: "Error",
    className: "bg-[color-mix(in_oklch,var(--critical)_13%,transparent)] text-[var(--critical)] ring-[color-mix(in_oklch,var(--critical)_30%,transparent)]",
  },
  miss: {
    icon: XCircle,
    label: "Missed",
    className: "bg-[color-mix(in_oklch,var(--critical)_13%,transparent)] text-[var(--critical)] ring-[color-mix(in_oklch,var(--critical)_30%,transparent)]",
  },
  warn: {
    icon: TriangleAlert,
    label: "Warning",
    className:
      "bg-[color-mix(in_oklch,var(--warning)_14%,transparent)] text-[color-mix(in_oklch,var(--warning)_78%,var(--foreground))] ring-[color-mix(in_oklch,var(--warning)_32%,transparent)]",
  },
  info: {
    icon: Info,
    label: "Info",
    className: "bg-muted text-muted-foreground ring-border",
  },
  neutral: {
    icon: CircleAlert,
    label: "Note",
    className: "bg-muted text-muted-foreground ring-border",
  },
};

export function StatusBadge({ tone, label, className, compact = false }: { tone: StatusTone; label?: string; className?: string; compact?: boolean }) {
  const t = TONES[tone];
  const Icon = t.icon;
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
        t.className,
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      <span className={cn(compact && "sr-only")}>{label ?? t.label}</span>
    </span>
  );
}

export function statusText(tone: StatusTone) {
  return tone === "pass"
    ? "text-[var(--good-text)]"
    : tone === "error" || tone === "miss"
      ? "text-[var(--critical)]"
      : tone === "warn"
        ? "text-[color-mix(in_oklch,var(--warning)_78%,var(--foreground))]"
        : "text-muted-foreground";
}
