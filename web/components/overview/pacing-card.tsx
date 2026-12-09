"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, TrendingDown } from "lucide-react";

import { PlatformIcon } from "@/components/app/platform-icon";
import { SectionTitle } from "@/components/app/page-header";
import { SqlSheet } from "@/components/app/sql-sheet";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useScope } from "@/hooks/use-scope";
import { apiGet } from "@/lib/api";
import { formatDate, formatMetric, PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";
import type { Pacing } from "@/lib/types";

export function pacingStatus(pct: number | null | undefined) {
  if (pct == null) return { label: "No plan", tone: "neutral" as const, Icon: CheckCircle2 };
  if (pct > 1.1) return { label: "Overspend risk", tone: "critical" as const, Icon: AlertTriangle };
  if (pct < 0.85) return { label: "Underspending", tone: "warning" as const, Icon: TrendingDown };
  return { label: "On track", tone: "good" as const, Icon: CheckCircle2 };
}

const TONE: Record<string, string> = {
  critical: "text-[var(--critical)]",
  warning: "text-[var(--warning)]",
  good: "text-[var(--good-text)]",
  neutral: "text-muted-foreground",
};

export function PacingCard() {
  const { client } = useScope();
  const { data, isLoading } = useQuery({ queryKey: ["pacing", client], queryFn: () => apiGet<Pacing>(`/api/pacing?client=${client}`) });
  if (isLoading || !data)
    return (
      <Card className="py-4">
        <CardContent className="px-4">
          <Skeleton className="h-48" />
        </CardContent>
      </Card>
    );
  const ccy = data.currency;
  const total = pacingStatus(data.total.projected_pct_of_plan);
  const dayFrac = data.days_elapsed / data.days_in_month;
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint={`${formatDate(data.month, { month: "long", year: "numeric" })} · day ${data.days_elapsed} of ${data.days_in_month}`}
          right={<SqlSheet sql={data.sql} />}
        >
          Budget pacing
        </SectionTitle>
        <div className="mb-4 flex items-baseline justify-between">
          <div>
            <div className="tabular text-2xl font-semibold">{formatMetric(data.total.projected_month_end, "currency", ccy, true)}</div>
            <div className="text-muted-foreground text-xs">projected month-end vs {formatMetric(data.total.planned, "currency", ccy, true)} plan</div>
          </div>
          <span className={`flex items-center gap-1 text-sm font-medium ${TONE[total.tone]}`}>
            <total.Icon className="size-4" /> {total.label}
          </span>
        </div>
        <div className="space-y-3">
          {data.platforms.map((p) => {
            const st = pacingStatus(p.projected_pct_of_plan);
            const proj = Math.min((p.projected_pct_of_plan ?? 0) * 100, 140);
            const mtd = p.planned ? Math.min((p.mtd_spend / p.planned) * 100, 140) : 0;
            return (
              <div key={p.platform}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium">
                    <PlatformIcon platform={p.platform} className="size-3.5" />
                    {PLATFORM_LABEL[p.platform]}
                  </span>
                  <span className={`flex items-center gap-1 ${TONE[st.tone]}`}>
                    <st.Icon className="size-3" />
                    {formatMetric(p.projected_pct_of_plan, "pct", ccy).replace(".00", "")} of plan
                  </span>
                </div>
                <div className="bg-muted relative h-2.5 overflow-visible rounded-full" title="Solid: spent so far. Light: projected by month end. Tick: today's prorated plan.">
                  <div className="absolute inset-y-0 left-0 rounded-full opacity-30" style={{ width: `${(proj / 140) * 100}%`, background: PLATFORM_COLOR[p.platform] }} />
                  <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(mtd / 140) * 100}%`, background: PLATFORM_COLOR[p.platform] }} />
                  <div className="bg-foreground/70 absolute -top-0.5 -bottom-0.5 w-0.5 rounded" style={{ left: `${(dayFrac * 100 * 100) / 140}%` }} />
                  <div className="bg-foreground/30 absolute -top-1 -bottom-1 w-px" style={{ left: `${(100 / 140) * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-muted-foreground mt-3 text-[11px]">Solid = spent so far · light = projected at the last-7-day run rate · tick = today · line = 100% of plan</p>
      </CardContent>
    </Card>
  );
}
