"use client";

import { BellRing, Bot, CircleCheck, Database, FileText, LayoutDashboard, Scale, ShieldCheck } from "lucide-react";
import { motion, type MotionValue } from "motion/react";

import { KpiCard } from "@/components/kpi/kpi-card";
import { useDemoOverview, useDemoReport } from "@/components/landing/data";
import { FactMarkdown } from "@/components/reports/fact-markdown";
import { Skeleton } from "@/components/ui/skeleton";

const NAV = [LayoutDashboard, Bot, BellRing, FileText, Scale, ShieldCheck];

/**
 * The hero's "screenshot" is the product itself: real KPI cards and the real weekly
 * report headline for the demo client, fetched live from the API.
 */
export function HeroMock({ radius }: { radius?: MotionValue<number> }) {
  const { data: overview } = useDemoOverview();
  const { data: report } = useDemoReport();
  const kpis = ["revenue", "roas", "conversions", "cpa"]
    .map((k) => overview?.kpis.find((x) => x.metric === k))
    .filter((k): k is NonNullable<typeof k> => !!k);
  const sql = report?.facts[report.headline.fact_ids[0]]?.sql;

  return (
    <div className="relative mx-auto w-full max-w-5xl">
      <div className="absolute -inset-x-10 -top-10 -bottom-16 rounded-[3rem] bg-[radial-gradient(50%_50%_at_50%_40%,color-mix(in_oklch,var(--brand)_30%,transparent),transparent)] blur-2xl" />
      {/* No opacity entrance: the KPI tiles inside refract, and an ancestor at opacity < 1
          blinds their backdrop. The landing's scroll-linked frame does the motion instead. */}
      <motion.div
        style={radius ? { borderRadius: radius } : undefined}
        className="bg-card relative overflow-hidden rounded-2xl border shadow-2xl ring-1 shadow-black/40 ring-white/5"
      >
        {/* window chrome */}
        <div className="flex items-center gap-2 border-b px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]/80" />
          <span className="size-2.5 rounded-full bg-[#febc2e]/80" />
          <span className="size-2.5 rounded-full bg-[#28c840]/80" />
          <div className="bg-muted/60 text-muted-foreground mx-auto hidden rounded-md px-3 py-0.5 font-mono text-[11px] sm:block">
            marketgpt / workspace / lumen-skincare
          </div>
        </div>
        <div className="flex">
          <div className="bg-sidebar hidden w-12 shrink-0 flex-col items-center gap-3 border-r py-4 sm:flex">
            {NAV.map((Icon, i) => (
              <span
                key={i}
                className={`flex size-7 items-center justify-center rounded-md ${i === 0 ? "bg-[color-mix(in_oklch,var(--brand)_20%,transparent)] text-[var(--brand)]" : "text-muted-foreground"}`}
              >
                <Icon className="size-3.5" />
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1 p-3 sm:p-5">
            <div className="mb-3 flex items-end justify-between gap-2">
              <div>
                <div className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">Lumen Skincare · last 30 days</div>
                <div className="text-sm font-semibold sm:text-base">Performance overview</div>
              </div>
              <span className="text-muted-foreground hidden items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] sm:inline-flex">
                <Database className="size-3" /> SQL
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
              {kpis.length
                ? kpis.map((k, i) => <KpiCard key={k.metric} kpi={k} currency={overview!.currency} index={i} />)
                : Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[150px] rounded-xl" />)}
            </div>
            <div className="mt-3 grid gap-3 sm:mt-4 md:grid-cols-[1.4fr_1fr]">
              <div className="bg-background/60 rounded-xl border p-3 sm:p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">Weekly report</span>
                  {report && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklch,var(--good)_14%,transparent)] px-2 py-0.5 text-[10px] font-medium text-[var(--good-text)]">
                      <CircleCheck className="size-3" /> Verified · {report.headline.verification.checked} numbers
                    </span>
                  )}
                </div>
                {report ? (
                  <FactMarkdown
                    markdown={report.headline.markdown}
                    facts={report.facts}
                    currency={report.currency}
                    className="text-sm leading-relaxed font-medium sm:text-base"
                  />
                ) : (
                  <Skeleton className="h-12 w-full" />
                )}
              </div>
              <div className="bg-background/60 hidden overflow-hidden rounded-xl border md:block">
                <div className="text-muted-foreground flex items-center gap-1.5 border-b px-3 py-1.5 text-[10px]">
                  <Database className="size-3" /> The query behind that sentence
                </div>
                <pre className="text-muted-foreground max-h-[108px] overflow-hidden p-3 font-mono text-[10px] leading-relaxed [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">
                  {sql ?? "SELECT …"}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
