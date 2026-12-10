"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { PlatformDot } from "@/components/app/platform-icon";
import { SectionTitle } from "@/components/app/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useScoped } from "@/hooks/use-api";
import { formatDate, formatMetric, PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";
import type { Timeseries } from "@/lib/types";

const METRICS: { key: string; label: string; format: string; additive: boolean }[] = [
  { key: "spend", label: "Spend", format: "currency", additive: true },
  { key: "revenue", label: "Revenue", format: "currency", additive: true },
  { key: "conversions", label: "Conversions", format: "number", additive: true },
  { key: "roas", label: "ROAS", format: "ratio", additive: false },
  { key: "cpa", label: "CPA", format: "currency2", additive: false },
];

type Row = Record<string, number | string | null>;

/**
 * One measure at a time (ADR-020: no dual axes). Additive measures are stacked by
 * platform so the total is the stack height; ratios are one line per platform plus
 * a dashed blended line, because ratios can't be stacked.
 */
/** `hasRevenue` is undefined until the client or data says which goal applies. */
export function TrendChart({ hasRevenue }: { hasRevenue: boolean | undefined }) {
  const metrics = METRICS.filter((m) => hasRevenue || !["revenue", "roas"].includes(m.key));
  const [metric, setMetric] = useState("spend");
  const m = metrics.find((x) => x.key === metric) ?? metrics[0];
  const mKey = m.key;
  const { data, isLoading } = useScoped<Timeseries>("/api/timeseries", { metrics: "spend,revenue,conversions,roas,cpa" });

  const { rows, platforms } = (() => {
    if (!data) return { rows: [] as Row[], platforms: [] as string[] };
    const ci = (c: string) => data.columns.indexOf(c);
    const byDate = new Map<string, Row>();
    const plats = new Set<string>();
    for (const r of data.rows) {
      const d = r[ci("date")] as string;
      const p = r[ci("platform")] as string;
      plats.add(p);
      const row = byDate.get(d) ?? { date: d };
      row[p] = r[ci(mKey)] as number | null;
      byDate.set(d, row);
    }
    const ti = (c: string) => data.total.columns.indexOf(c);
    for (const r of data.total.rows) {
      const row = byDate.get(r[ti("date")] as string);
      if (row) row.total = r[ti(mKey)] as number | null;
    }
    const order = ["meta", "google", "tiktok"].filter((p) => plats.has(p));
    return { rows: [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))), platforms: order };
  })();

  const ccy = data?.currency ?? "USD";
  const tick = (v: number) => formatMetric(v, m.format, ccy, true);

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint={m.additive ? "Stacked by platform: the top edge is the total" : "Per platform, dashed = blended across platforms"}
          right={
            // Until the goal is known, hold the tabs' height instead of showing the wrong set
            // (the lead-gen tabs used to swap for the revenue ones and shift the row).
            hasRevenue === undefined ? (
              <div className="h-8 w-80 max-w-full" aria-hidden />
            ) : (
            // Illusion of completeness: on a phone the row runs to the card's edge, so the last tab
            // is visibly cut (a sign there is more), and a swipe snaps to whole tabs.
            <Tabs
              value={m.key}
              onValueChange={setMetric}
              className="-mr-4 max-w-[calc(100%+1rem)] snap-x snap-mandatory overflow-x-auto pr-4 sm:mr-0 sm:max-w-full sm:pr-0"
            >
              <TabsList className="h-8">
                {metrics.map((x) => (
                  <TabsTrigger key={x.key} value={x.key} className="snap-start px-2.5 text-xs">
                    {x.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            )
          }
        >
          Daily trend
        </SectionTitle>
        {isLoading || !data ? (
          <>
            <Skeleton className="h-[280px] w-full" />
            {/* Holds the legend row's height so the cards below do not jump when data lands. */}
            <div aria-hidden className="mt-2 h-4" />
          </>
        ) : (
          <>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                {m.additive ? (
                  <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                    <XAxis dataKey="date" tickFormatter={(d) => formatDate(d)} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} minTickGap={32} fontSize={11} stroke="var(--muted-foreground)" />
                    <YAxis tickFormatter={tick} tickLine={false} axisLine={false} width={56} fontSize={11} stroke="var(--muted-foreground)" />
                    <Tooltip content={<TrendTooltip format={m.format} ccy={ccy} platforms={platforms} showTotal />} cursor={{ stroke: "var(--chart-axis)" }} />
                    {platforms.map((p) => (
                      <Area
                        key={p}
                        type="monotone"
                        dataKey={p}
                        stackId="1"
                        stroke={PLATFORM_COLOR[p]}
                        strokeWidth={1.5}
                        fill={PLATFORM_COLOR[p]}
                        fillOpacity={0.22}
                        isAnimationActive={false}
                      />
                    ))}
                  </AreaChart>
                ) : (
                  <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                    <XAxis dataKey="date" tickFormatter={(d) => formatDate(d)} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} minTickGap={32} fontSize={11} stroke="var(--muted-foreground)" />
                    <YAxis tickFormatter={tick} tickLine={false} axisLine={false} width={56} fontSize={11} stroke="var(--muted-foreground)" />
                    <Tooltip content={<TrendTooltip format={m.format} ccy={ccy} platforms={platforms} showTotal blendedLabel />} cursor={{ stroke: "var(--chart-axis)" }} />
                    {platforms.map((p) => (
                      <Line key={p} type="monotone" dataKey={p} stroke={PLATFORM_COLOR[p]} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
                    ))}
                    <Line type="monotone" dataKey="total" stroke="var(--foreground)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
            <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-4 text-xs">
              {platforms.map((p) => (
                <span key={p} className="flex items-center gap-1.5">
                  <PlatformDot platform={p} />
                  {PLATFORM_LABEL[p]}
                </span>
              ))}
              {!m.additive && (
                <span className="flex items-center gap-1.5">
                  <span className="border-foreground w-4 border-t border-dashed" /> Blended
                </span>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

type TooltipProps = {
  active?: boolean;
  payload?: { dataKey: string; value: number; payload: Row }[];
  label?: string;
  format: string;
  ccy: string;
  platforms: string[];
  showTotal?: boolean;
  blendedLabel?: boolean;
};

function TrendTooltip({ active, payload, label, format, ccy, platforms, showTotal, blendedLabel }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-popover text-popover-foreground min-w-44 rounded-lg border px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-medium">{label ? formatDate(label, { weekday: "short", day: "numeric", month: "short" }) : ""}</div>
      {platforms.map((p) => (
        <div key={p} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5">
            <PlatformDot platform={p} />
            {PLATFORM_LABEL[p]}
          </span>
          <span className="tabular font-medium">{formatMetric(row[p] as number, format, ccy)}</span>
        </div>
      ))}
      {showTotal && (
        <div className="mt-1 flex justify-between gap-4 border-t pt-1 font-medium">
          <span>{blendedLabel ? "Blended" : "Total"}</span>
          <span className="tabular">{formatMetric(row.total as number, format, ccy)}</span>
        </div>
      )}
    </div>
  );
}
