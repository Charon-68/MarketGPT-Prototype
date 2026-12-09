"use client";

import { ArrowUpRight, CircleCheck, Lock } from "lucide-react";

import { BrandMark, BrandName } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Illustrative bar heights for the preview only (labelled "sample" in the UI).
const BARS = [38, 52, 44, 61, 57, 70, 66, 82, 74, 90];

/** A miniature of what the client sees, drawn entirely from the live brand variables. */
export function BrandPreview() {
  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <span className="text-sm font-semibold">Live preview</span>
        <span className="text-muted-foreground rounded-full border px-2 py-0.5 text-[10px]">sample data</span>
      </div>
      <div className="bg-background relative p-4">
        <div className="brand-glow pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative">
          {/* portal header */}
          <div className="bg-card/80 flex items-center justify-between rounded-[var(--radius)] border px-3 py-2 backdrop-blur">
            <div className="flex min-w-0 items-center gap-2">
              <BrandMark size={24} />
              <BrandName className="truncate text-sm" />
            </div>
            <span className="text-muted-foreground inline-flex items-center gap-1 text-[10px]">
              <Lock className="size-2.5" /> Client portal
            </span>
          </div>

          {/* KPI card */}
          <div className="bg-card mt-3 rounded-[calc(var(--radius)*1.4)] border p-3.5">
            <div className="text-muted-foreground flex items-center justify-between text-xs font-medium">
              <span>Revenue</span>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[color-mix(in_oklch,var(--good)_14%,transparent)] px-1.5 py-0.5 text-[10px] text-[var(--good-text)]">
                <ArrowUpRight className="size-3" /> 12.0%
              </span>
            </div>
            <div className="tabular mt-1 text-2xl font-semibold tracking-tight">₹12.4L</div>
            <div className="mt-3 flex h-14 items-end gap-1" aria-hidden>
              {BARS.map((h, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t-[calc(var(--radius)*0.35)]"
                  style={{
                    height: `${h}%`,
                    background: i === BARS.length - 1 ? "var(--brand)" : "color-mix(in oklch, var(--brand) 35%, transparent)",
                  }}
                />
              ))}
            </div>
          </div>

          {/* sentence with a fact chip */}
          <p className="bg-card mt-3 rounded-[var(--radius)] border p-3 text-sm leading-relaxed">
            ROAS improved to{" "}
            <span className="rounded-[0.3em] bg-[color-mix(in_oklch,var(--brand)_14%,transparent)] px-[0.22em] font-semibold shadow-[inset_0_-1.5px_0_color-mix(in_oklch,var(--brand)_70%,transparent)]">
              3.42x
            </span>{" "}
            this week.
            <span className="mt-2 flex items-center gap-1 text-[11px] text-[var(--good-text)]">
              <CircleCheck className="size-3" /> Verified
            </span>
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm">Primary action</Button>
            <Button size="sm" variant="outline">
              Secondary
            </Button>
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ color: "var(--brand-accent)", background: "color-mix(in oklch, var(--brand-accent) 16%, transparent)" }}
            >
              Accent
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
