"use client";

import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { motion } from "motion/react";

import { Sparkline } from "@/components/charts/sparkline";
import { useLens } from "@/components/glass/use-refraction";
import { RollingNumber } from "@/components/kpi/rolling-number";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { deltaTone, formatDelta, formatMetric } from "@/lib/format";
import type { Kpi } from "@/lib/types";
import { cn } from "@/lib/utils";

export function DeltaPill({ delta, goodDirection, className }: { delta: number | null; goodDirection: string; className?: string }) {
  const tone = deltaTone(delta, goodDirection);
  const Icon = delta === null || Math.abs(delta) < 0.005 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "tabular inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium",
        tone === "good" && "bg-[color-mix(in_oklch,var(--good)_14%,transparent)] text-[var(--good-text)]",
        tone === "bad" && "bg-[color-mix(in_oklch,var(--critical)_14%,transparent)] text-[var(--critical)]",
        tone === "neutral" && "bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {formatDelta(delta)}
      <span className="sr-only">{tone === "good" ? "(improved)" : tone === "bad" ? "(worsened)" : ""}</span>
    </span>
  );
}

export function KpiCard({ kpi, currency, index = 0 }: { kpi: Kpi; currency: string; index?: number }) {
  const tone = deltaTone(kpi.delta_pct, kpi.good_direction);
  const color = tone === "bad" ? "var(--critical)" : "var(--brand)";
  // Agentic glass tile: lit by the pointer, and on hover its rim bends the stars behind it.
  const lens = useLens<HTMLDivElement>(undefined, { strength: 10, blur: 2 });
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 5) * 0.03, duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
      <Card
        ref={lens}
        className="group glass-specular glass-refract-hover relative gap-0 overflow-hidden py-0 transition-shadow hover:shadow-md [--glass-fill-data:oklch(0.14_0.01_275/62%)]"
      >
        <div className="px-4 pt-4">
          <div className="text-muted-foreground flex items-baseline justify-between text-xs font-medium">
            <span>{kpi.label}</span>
            <DeltaPill delta={kpi.delta_pct} goodDirection={kpi.good_direction} />
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="tabular mt-2 text-2xl font-semibold tracking-tight">
                <RollingNumber value={formatMetric(kpi.value, kpi.format, currency, kpi.format === "currency" || kpi.format === "int")} />
              </div>
            </TooltipTrigger>
            <TooltipContent>
              {formatMetric(kpi.value, kpi.format, currency)} now · {formatMetric(kpi.previous, kpi.format, currency)} previous period
            </TooltipContent>
          </Tooltip>
          <div className="text-muted-foreground mt-0.5 text-[11px]">
            vs {formatMetric(kpi.previous, kpi.format, currency, true)} prev. period
          </div>
        </div>
        <div className="mt-2 -mb-px">
          <Sparkline data={kpi.sparkline} color={color} height={44} />
        </div>
      </Card>
    </motion.div>
  );
}
