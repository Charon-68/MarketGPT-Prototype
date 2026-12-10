"use client";

import { CircleCheck, Database, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";

import { SqlBlock } from "@/components/app/sql-sheet";
import type { Fact, SectionVerification } from "@/components/reports/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatMetric } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Where a fact without SQL came from (engines compute these from SQL results upstream). */
export function factSource(id: string) {
  if (id.startsWith("alert")) return "Anomaly engine: robust z-score vs a 28-day weekday-adjusted median, on warehouse data.";
  if (id.startsWith("adv")) return "Budget advisor: fitted response curves on daily warehouse data (observational).";
  if (id.startsWith("pacing")) return "Pacing: month-to-date spend vs the budget plan table.";
  return "Computed deterministically in the report's fact pack.";
}

export function formatFact(f: Fact, currency: string) {
  if (f.value === null || f.value === undefined) return "–";
  if (f.format === "z") return `z = ${f.value.toFixed(2)}`;
  return formatMetric(f.value, f.format, f.currency ?? currency);
}

/**
 * Renders a report/copilot sentence whose numbers arrive as `[2.99x](#fact:kpi.roas)`.
 * Each becomes a chip; hover or tap shows the fact's label, value and source SQL.
 */
export function FactMarkdown({
  markdown,
  facts,
  currency,
  variant = "chip",
  footnotes,
  marker,
  className,
}: {
  markdown: string;
  facts: Record<string, Fact>;
  currency: string;
  variant?: "chip" | "plain";
  /** plain variant: fact id -> footnote number, rendered as a superscript source reference */
  footnotes?: Record<string, number>;
  /** Marker highlight behind the text: "draw" pens it in once, "static" shows it finished (print). */
  marker?: "draw" | "static";
  className?: string;
}) {
  const components: Components = {
    p: ({ children }) => (
      <span className="block">
        {marker ? <span className={cn("marker", marker === "draw" && "marker-draw")}>{children}</span> : children}
      </span>
    ),
    code: ({ children }) => (
      <span className={cn("font-medium", variant === "chip" && "bg-muted/70 rounded px-1 py-px text-[0.92em]")}>{children}</span>
    ),
    a: ({ href, children }) => {
      const id = href?.startsWith("#fact:") ? decodeURIComponent(href.slice(6)) : null;
      if (!id) return <span>{children}</span>;
      const fact = facts[id];
      if (variant === "plain")
        return (
          <>
            <strong className="tabular font-semibold">{children}</strong>
            {footnotes?.[id] !== undefined && <sup className="fact-ref ml-px text-[0.62em] font-medium opacity-60">{footnotes[id]}</sup>}
          </>
        );
      return (
        <FactChip fact={fact} id={id} currency={currency}>
          {children}
        </FactChip>
      );
    },
  };
  return (
    <div className={className}>
      <ReactMarkdown components={components}>{markdown}</ReactMarkdown>
    </div>
  );
}

export function FactChip({ fact, id, currency, children }: { fact?: Fact; id: string; currency: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hover = (v: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(v), v ? 120 : 160);
  };
  const missing = !fact;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onMouseEnter={() => hover(true)}
          onMouseLeave={() => hover(false)}
          className={cn(
            "tabular inline cursor-pointer rounded-[0.3em] px-[0.22em] py-[0.02em] font-semibold [box-decoration-break:clone]",
            missing
              ? "bg-[color-mix(in_oklch,var(--warning)_14%,transparent)] shadow-[inset_0_-1.5px_0_var(--warning)]"
              : "bg-[color-mix(in_oklch,var(--brand)_14%,transparent)] shadow-[inset_0_-1.5px_0_color-mix(in_oklch,var(--brand)_70%,transparent)] hover:bg-[color-mix(in_oklch,var(--brand)_26%,transparent)]",
          )}
          aria-label={fact ? `${fact.label}: show source` : `Unbound number ${id}`}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[min(92vw,460px)] p-0"
        side="top"
        onMouseEnter={() => hover(true)}
        onMouseLeave={() => hover(false)}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="border-b px-3 py-2.5">
          <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
            {fact ? (
              <CircleCheck className="size-3 text-[var(--good-text)]" aria-hidden />
            ) : (
              <TriangleAlert className="size-3 text-[var(--warning)]" aria-hidden />
            )}
            {fact ? "Bound to a warehouse fact" : "Unknown fact id"}
            <span className="ml-auto truncate font-mono opacity-70">{id}</span>
          </div>
          {fact && (
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <span className="text-sm">{fact.label}</span>
              <span className="tabular text-base font-semibold">{formatFact(fact, currency)}</span>
            </div>
          )}
        </div>
        {fact?.sql ? (
          <div className="max-h-64 overflow-auto p-2">
            <div className="text-muted-foreground mb-1.5 flex items-center gap-1 px-1 text-[11px]">
              <Database className="size-3" /> Source SQL
            </div>
            <SqlBlock sql={fact.sql} compact />
          </div>
        ) : fact ? (
          <p className="text-muted-foreground px-3 py-2.5 text-xs">{factSource(id)}</p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export function SectionCheck({ v }: { v: SectionVerification }) {
  if (v.status === "verified")
    return (
      <span title={`${v.checked} number${v.checked === 1 ? "" : "s"} checked against the warehouse`} className="text-[var(--good-text)]">
        <CircleCheck className="size-3.5" aria-label="verified" />
      </span>
    );
  if (v.status === "flagged")
    return (
      <span title="A number here did not match the warehouse" className="text-[var(--warning)]">
        <TriangleAlert className="size-3.5" aria-label="flagged" />
      </span>
    );
  return <span className="bg-muted-foreground/40 mt-1.5 inline-block size-1.5 rounded-full" title="No numbers to check" aria-hidden />;
}
