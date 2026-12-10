"use client";

import { Database } from "lucide-react";
import { useRef, useState } from "react";

import { SqlBlock } from "@/components/app/sql-sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { ScrambleText } from "./scramble-text";
import type { Fact } from "./types";

/**
 * A number in the answer that came out of SQL. Hover (or tap / focus + Enter) to see
 * its label, raw value and the query that produced it.
 */
export function FactChip({
  display,
  fact,
  factId,
  decodeKey,
}: {
  display: React.ReactNode;
  fact?: Fact;
  factId: string;
  /** When set, the chip's text decodes into its value once (newest verified answer only). */
  decodeKey?: string;
}) {
  const text = typeof display === "string" ? display : Array.isArray(display) && display.every((d) => typeof d === "string") ? display.join("") : null;
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hover = (v: boolean, delay: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(v), delay);
  };
  // Hover opens for mouse users only; touch and keyboard toggle with tap / Enter.
  const enter = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") hover(true, 150);
  };
  const leave = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") hover(false, 200);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onPointerEnter={enter}
          onPointerLeave={leave}
          className="tabular hit-area text-foreground relative decoration-brand/50 hover:bg-brand/12 focus-visible:ring-ring/60 data-[state=open]:bg-brand/15 -mx-0.5 inline cursor-help rounded-[5px] bg-[color-mix(in_oklch,var(--brand)_9%,transparent)] px-1 py-px font-medium underline decoration-dotted underline-offset-[3px] outline-none focus-visible:ring-2"
        >
          {decodeKey && text ? <ScrambleText text={text} playKey={`${decodeKey}:${factId}`} /> : display}
          <span className="sr-only"> ({fact?.label ?? factId}; show source)</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(30rem,calc(100vw-2rem))] p-0"
        onPointerEnter={enter}
        onPointerLeave={leave}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="border-b px-3 py-2.5">
          <div className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">Verified fact</div>
          <div className="mt-0.5 flex items-baseline justify-between gap-3">
            <span className="text-sm leading-snug">{fact?.label ?? "Unknown fact"}</span>
            <span className="tabular shrink-0 text-base font-semibold">{display}</span>
          </div>
          <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 font-mono text-[11px]">
            <span className="truncate">id {factId}</span>
            {fact && typeof fact.value === "number" && <span>raw {Number(fact.value.toPrecision(10))}</span>}
          </div>
        </div>
        {fact?.sql ? (
          <div className="max-h-64 overflow-auto p-2">
            <div className="text-muted-foreground mb-1.5 flex items-center gap-1.5 px-1 text-[11px]">
              <Database className="size-3" aria-hidden /> Computed by
            </div>
            <SqlBlock sql={fact.sql} compact />
          </div>
        ) : (
          <p className="text-muted-foreground px-3 py-2.5 text-xs">Returned by a tool without a SQL statement (computed server-side).</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
