"use client";

import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { useMotionValueEvent, useSpring } from "motion/react";
import { useEffect, useRef } from "react";

import { formatMoney, formatMetric } from "@/lib/format";
import type { Confidence } from "@/lib/whatif";
import { cn } from "@/lib/utils";

/** Status colour + icon + label, never colour alone. */
export function ConfidenceBadge({ level, className, prefix = "confidence" }: { level: Confidence; className?: string; prefix?: string }) {
  const map = {
    high: { Icon: CircleCheck, color: "var(--good-text)", bg: "var(--good)" },
    medium: { Icon: TriangleAlert, color: "var(--warning)", bg: "var(--warning)" },
    low: { Icon: CircleAlert, color: "var(--serious)", bg: "var(--serious)" },
  }[level];
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", className)}
      style={{ color: map.color, background: `color-mix(in oklch, ${map.bg} 14%, transparent)` }}
    >
      <map.Icon className="size-3" aria-hidden />
      <span className="capitalize">{level}</span> {prefix}
    </span>
  );
}

/** Outcome formatting: revenue is money, lead clients count conversions. */
export function fmtOutcome(v: number | null | undefined, outcome: string, ccy: string, compact = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  if (v < 0) return `−${fmtOutcome(-v, outcome, ccy, compact)}`;
  if (outcome === "revenue") return formatMoney(v, ccy, { compact });
  return formatMetric(v, "number", ccy, false);
}

export function signed(v: number, fmt: (x: number) => string) {
  if (Math.abs(v) < 1e-9) return fmt(0);
  return v > 0 ? `+${fmt(v)}` : `−${fmt(Math.abs(v))}`;
}

export function money(v: number, ccy: string, compact = false): string {
  if (v < 0) return `−${money(-v, ccy, compact)}`;
  return formatMoney(v, ccy, compact ? { compact: true } : { decimals: 0 });
}

/** A number that eases to its new value instead of jumping (what-if feedback). */
export function AnimatedNumber({ value, format, className }: { value: number; format: (v: number) => string; className?: string }) {
  const spring = useSpring(value, { stiffness: 220, damping: 32, mass: 0.6 });
  const ref = useRef<HTMLSpanElement>(null);
  const fmtRef = useRef(format);
  useEffect(() => {
    fmtRef.current = format;
  });
  useEffect(() => {
    spring.set(value);
  }, [spring, value]);
  useMotionValueEvent(spring, "change", (v) => {
    if (ref.current) ref.current.textContent = fmtRef.current(v);
  });
  return (
    <span ref={ref} className={cn("tabular", className)}>
      {format(value)}
    </span>
  );
}
