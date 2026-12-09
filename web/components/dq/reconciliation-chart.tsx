"use client";

import { useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { SectionTitle } from "@/components/app/page-header";
import { PlatformDot } from "@/components/app/platform-icon";
import { StatusBadge } from "@/components/dq/status";
import type { Reconciliation } from "@/components/dq/types";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { compactNumber, formatDate, PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";

const ORDER = ["meta", "google", "tiktok"];
const ORDERS_COLOR = "var(--foreground)";
const CLAIMED_COLOR = "var(--chart-5)";

/**
 * Platform-claimed conversions vs first-party orders on ONE axis (same unit).
 * Weekly: claimed stacked by platform, orders as a line. Daily: claimed total vs
 * orders, so a pixel break (claimed collapses while orders hold) is unmissable.
 */
export function ReconciliationChart({ data, isLoading, platforms }: { data?: Reconciliation; isLoading: boolean; platforms: string[] }) {
  const [grain, setGrain] = useState<"weekly" | "daily">("weekly");
  const det = data?.dq_details;
  const flagged = det?.flagged_days ?? [];
  const plats = ORDER.filter((p) => platforms.includes(p) || data?.series.some((s) => s[p] != null));

  const weekly = (data?.series ?? []).map((w) => ({ ...w, orders: w.orders ?? null }));
  const flaggedWeeks = new Set(
    flagged.map((d) => {
      const wk = weekly.filter((w) => w.week <= d).at(-1);
      return wk?.week;
    }),
  );
  const daily = det?.daily ?? [];

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint="Conversions the platforms claim vs real orders from the client's store. Same unit, one axis."
          right={
            data?.has_orders && det ? (
              <Tabs value={grain} onValueChange={(v) => setGrain(v as typeof grain)}>
                <TabsList className="h-8">
                  <TabsTrigger value="weekly" className="px-2.5 text-xs">Weekly</TabsTrigger>
                  <TabsTrigger value="daily" className="px-2.5 text-xs">Daily</TabsTrigger>
                </TabsList>
              </Tabs>
            ) : null
          }
        >
          Attribution reconciliation
        </SectionTitle>

        {isLoading || !data ? (
          <Skeleton className="h-[300px] w-full" />
        ) : !data.has_orders ? (
          <div className="text-muted-foreground flex h-[300px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-center text-sm">
            <span className="text-foreground font-medium">No first-party order feed for this client</span>
            <span className="max-w-sm text-xs">
              Lead-gen clients report CRM leads, not orders, so there is nothing to reconcile platform claims against yet.
            </span>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
            <div className="min-w-0">
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  {grain === "weekly" ? (
                    <ComposedChart data={weekly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%">
                      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="week" tickFormatter={(d) => formatDate(d)} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} minTickGap={20} fontSize={11} stroke="var(--muted-foreground)" />
                      <YAxis tickFormatter={(v) => compactNumber(v)} tickLine={false} axisLine={false} width={44} fontSize={11} stroke="var(--muted-foreground)" />
                      <Tooltip content={<WeeklyTip plats={plats} flaggedWeeks={flaggedWeeks} />} cursor={{ fill: "var(--muted)", opacity: 0.4 }} />
                      {[...flaggedWeeks].filter(Boolean).map((w) => (
                        <ReferenceArea key={w} x1={w} x2={w} fill="var(--critical)" fillOpacity={0.1} stroke="none" ifOverflow="extendDomain" />
                      ))}
                      {plats.map((p, i) => (
                        <Bar key={p} dataKey={p} stackId="claimed" fill={PLATFORM_COLOR[p]} fillOpacity={0.85} radius={i === plats.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />
                      ))}
                      <Line type="monotone" dataKey="orders" stroke={ORDERS_COLOR} strokeWidth={2} dot={{ r: 2.5, fill: ORDERS_COLOR, strokeWidth: 0 }} isAnimationActive={false} />
                    </ComposedChart>
                  ) : (
                    <LineChart data={daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="date" tickFormatter={(d) => formatDate(d)} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} minTickGap={32} fontSize={11} stroke="var(--muted-foreground)" />
                      <YAxis tickFormatter={(v) => compactNumber(v)} tickLine={false} axisLine={false} width={44} fontSize={11} stroke="var(--muted-foreground)" />
                      <Tooltip content={<DailyTip flagged={flagged} />} cursor={{ stroke: "var(--chart-axis)" }} />
                      {flagged.length > 0 && (
                        <ReferenceArea
                          x1={flagged[0]}
                          x2={flagged[flagged.length - 1]}
                          fill="var(--critical)"
                          fillOpacity={0.12}
                          stroke="none"
                          label={{ value: "Claims collapse", position: "insideTop", fontSize: 10, fill: "var(--muted-foreground)" }}
                        />
                      )}
                      <Line type="monotone" dataKey="claimed" stroke={CLAIMED_COLOR} strokeWidth={1.75} dot={false} isAnimationActive={false} />
                      <Line type="monotone" dataKey="actual" stroke={ORDERS_COLOR} strokeWidth={1.75} dot={false} isAnimationActive={false} />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
              <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                {grain === "weekly" ? (
                  plats.map((p) => (
                    <span key={p} className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-[2px]" style={{ background: PLATFORM_COLOR[p] }} />
                      {PLATFORM_LABEL[p]} claimed
                    </span>
                  ))
                ) : (
                  <span className="flex items-center gap-1.5">
                    <span className="h-0.5 w-4 rounded" style={{ background: CLAIMED_COLOR }} /> Claimed, all platforms
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 rounded" style={{ background: ORDERS_COLOR }} /> First-party orders
                </span>
                {flagged.length > 0 && (
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-[2px] bg-[var(--critical)] opacity-25" /> Flagged: {flagged.length > 1 ? `${formatDate(flagged[0])}–${formatDate(flagged[flagged.length - 1])}` : formatDate(flagged[0])}
                  </span>
                )}
              </div>
            </div>
            <RatioPanel data={data} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RatioPanel({ data }: { data: Reconciliation }) {
  const det = data.dq_details;
  const band = det?.expected_band ?? [1.3, 1.5];
  const ratio = data.ratio ?? det?.overall_ratio ?? null;
  const inBand = ratio != null && ratio >= band[0] && ratio <= band[1];
  const flagged = det?.flagged_days ?? [];
  const daily = det?.daily ?? [];
  const byPlat = Object.entries(det?.by_platform_ratio ?? {}).sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const maxShare = Math.max(1, ...byPlat.map(([, v]) => v));
  return (
    <div className="bg-muted/25 flex flex-col gap-4 rounded-lg border p-3.5">
      <div>
        <div className="text-muted-foreground text-xs font-medium">Claimed ÷ actual</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="tabular text-3xl font-semibold tracking-tight">{ratio != null ? `${ratio.toFixed(2)}×` : "–"}</span>
        </div>
        <div className="text-muted-foreground mt-1 text-[11px]">
          {compactNumber(data.claimed)} claimed · {compactNumber(data.orders)} orders · normal {band[0].toFixed(1)}–{band[1].toFixed(1)}×
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <StatusBadge tone={inBand ? "pass" : "warn"} label={inBand ? "Within normal band" : "Outside normal band"} />
          {flagged.length > 0 && <StatusBadge tone="warn" label={`${flagged.length} days flagged`} />}
        </div>
      </div>
      {daily.length > 0 && (
        <div>
          <div className="text-muted-foreground mb-1 text-[11px] font-medium">Daily ratio · shaded = normal band</div>
          <div className="h-16">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={daily} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                <YAxis hide domain={[0.8, "dataMax"]} />
                <XAxis dataKey="date" hide />
                <ReferenceArea y1={band[0]} y2={band[1]} fill="var(--foreground)" fillOpacity={0.1} stroke="none" />
                {flagged.length > 0 && <ReferenceArea x1={flagged[0]} x2={flagged[flagged.length - 1]} fill="var(--critical)" fillOpacity={0.12} stroke="none" />}
                <Tooltip
                  cursor={{ stroke: "var(--chart-axis)" }}
                  content={({ active, payload }) =>
                    active && payload?.length ? (
                      <div className="bg-popover rounded-md border px-2 py-1 text-[11px] shadow">
                        {formatDate(String(payload[0].payload.date))}: <span className="tabular font-medium">{Number(payload[0].value).toFixed(2)}×</span>
                      </div>
                    ) : null
                  }
                />
                <Line type="monotone" dataKey="ratio" stroke="var(--foreground)" strokeWidth={1.25} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      {byPlat.length > 0 && (
        <div>
          <div className="text-muted-foreground mb-1.5 text-[11px] font-medium">Each platform&apos;s claims ÷ all orders</div>
          <div className="space-y-1.5">
            {byPlat.map(([p, v]) => (
              <div key={p} className="grid grid-cols-[64px_1fr_40px] items-center gap-2 text-xs">
                <span className="flex items-center gap-1.5">
                  <PlatformDot platform={p} />
                  {PLATFORM_LABEL[p] === "Google Ads" ? "Google" : PLATFORM_LABEL[p] ?? p}
                </span>
                <span className="bg-muted h-1.5 overflow-hidden rounded-full">
                  <span className="block h-full rounded-full" style={{ width: `${(v / maxShare) * 100}%`, background: PLATFORM_COLOR[p] }} />
                </span>
                <span className="tabular text-right">{v.toFixed(2)}×</span>
              </div>
            ))}
          </div>
          <p className="text-muted-foreground mt-2 text-[11px] leading-relaxed">
            They add up to more than 1× because attribution windows overlap. A sudden drop while orders hold steady is a tracking break, not lost demand.
          </p>
        </div>
      )}
    </div>
  );
}

type TipProps = { active?: boolean; payload?: { payload: Record<string, number | string | null> }[]; label?: string };

function WeeklyTip({ active, payload, label, plats, flaggedWeeks }: TipProps & { plats: string[]; flaggedWeeks: Set<string | undefined> }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  const claimed = Number(r.claimed_total ?? 0);
  const orders = r.orders == null ? null : Number(r.orders);
  return (
    <div className="bg-popover text-popover-foreground min-w-48 rounded-lg border px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-medium">Week of {label ? formatDate(label, { day: "numeric", month: "short", year: "numeric" }) : ""}</div>
      {plats.map((p) => (
        <div key={p} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5">
            <PlatformDot platform={p} />
            {PLATFORM_LABEL[p]}
          </span>
          <span className="tabular">{Math.round(Number(r[p] ?? 0)).toLocaleString("en-US")}</span>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t pt-1">
        <span>Claimed total</span>
        <span className="tabular font-medium">{Math.round(claimed).toLocaleString("en-US")}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span>First-party orders</span>
        <span className="tabular font-medium">{orders == null ? "–" : orders.toLocaleString("en-US")}</span>
      </div>
      <div className="text-muted-foreground flex justify-between gap-4">
        <span>Ratio</span>
        <span className="tabular">{orders ? `${(claimed / orders).toFixed(2)}×` : "–"}</span>
      </div>
      {flaggedWeeks.has(String(label)) && <div className="mt-1.5"><StatusBadge tone="warn" label="Contains flagged days" /></div>}
    </div>
  );
}

function DailyTip({ active, payload, label, flagged }: TipProps & { flagged: string[] }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="bg-popover text-popover-foreground min-w-44 rounded-lg border px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-medium">{label ? formatDate(label, { weekday: "short", day: "numeric", month: "short" }) : ""}</div>
      <div className="flex justify-between gap-4 py-0.5">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: CLAIMED_COLOR }} /> Claimed
        </span>
        <span className="tabular">{Number(r.claimed).toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>
      </div>
      <div className="flex justify-between gap-4 py-0.5">
        <span className="flex items-center gap-1.5">
          <span className="bg-foreground size-2 rounded-full" /> Orders
        </span>
        <span className="tabular">{Number(r.actual).toLocaleString("en-US")}</span>
      </div>
      <div className="text-muted-foreground mt-1 flex justify-between gap-4 border-t pt-1">
        <span>Ratio</span>
        <span className="tabular">{Number(r.ratio).toFixed(2)}×</span>
      </div>
      {flagged.includes(String(label)) && <div className="mt-1.5"><StatusBadge tone="warn" label="Flagged day" /></div>}
    </div>
  );
}
