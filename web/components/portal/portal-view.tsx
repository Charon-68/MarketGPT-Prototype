"use client";

import { useQuery } from "@tanstack/react-query";
import { Bot, CircleCheck, FileCode2, Link2Off, Lock, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { PlatformIcon } from "@/components/app/platform-icon";
import { BrandMark, BrandName } from "@/components/brand/logo";
import { DeltaPill } from "@/components/kpi/kpi-card";
import { RollingNumber } from "@/components/kpi/rolling-number";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError, apiGet } from "@/lib/api";
import { formatDate, formatMetric, formatRange, PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";

type Portal = {
  client: { client_id: string; name: string; reporting_currency: string; goal: string };
  currency: string;
  range: { start: string; end: string };
  totals: { columns: string[]; row: (number | null)[] | null };
  weekly: { columns: string[]; rows: (string | number | null)[][] };
  platforms: { columns: string[]; rows: (string | number | null)[][] };
  report: {
    headline: string;
    highlights: string[];
    range: { start: string; end: string };
    verification: string;
    mode: "ai" | "template";
  } | null;
};

const KPI_DEFS = [
  { key: "spend", label: "Spend", format: "currency", good: "neutral" },
  { key: "revenue", label: "Revenue", format: "currency", good: "up" },
  { key: "roas", label: "ROAS", format: "ratio", good: "up" },
  { key: "conversions", label: "Conversions", format: "number", good: "up" },
  { key: "cpa", label: "Cost / conversion", format: "currency2", good: "down" },
];

export function PortalView() {
  const { token } = useParams<{ token: string }>();
  const { data, error, isLoading } = useQuery({
    queryKey: ["portal", token],
    queryFn: () => apiGet<Portal>(`/api/portal/${encodeURIComponent(token)}`),
    retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 1,
  });

  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="brand-glow pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-60" />
      <header className="relative border-b backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={30} />
            <div className="min-w-0">
              <BrandName className="block truncate text-sm" />
              <div className="text-muted-foreground text-[11px]">Client portal</div>
            </div>
          </div>
          <span className="text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs">
            <Lock className="size-3" /> Read-only
          </span>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {error ? (
          <InvalidLink status={error instanceof ApiError ? error.status : 0} message={(error as Error).message} />
        ) : isLoading || !data ? (
          <PortalSkeleton />
        ) : (
          <PortalBody data={data} />
        )}
      </main>

      <footer className="text-muted-foreground relative mx-auto w-full max-w-6xl px-4 pb-10 text-xs sm:px-6">
        {!error && (
          <>
            Shared by <BrandName className="text-foreground font-medium" /> ·{" "}
          </>
        )}
        Powered by MarketGPT · concept build, synthetic data
      </footer>
    </div>
  );
}

function PortalBody({ data }: { data: Portal }) {
  const ccy = data.currency;
  const row = data.totals.row ?? [];
  const val = (k: string) => {
    const i = data.totals.columns.indexOf(k);
    return i >= 0 ? (row[i] as number | null) : null;
  };
  const hasRevenue = (val("revenue") ?? 0) > 0;
  const kpis = KPI_DEFS.filter((k) => hasRevenue || !["revenue", "roas"].includes(k.key));

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <div className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Performance dashboard</div>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{data.client.name}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Last 30 days · {formatRange(data.range)} · compared with the 30 days before
        </p>
      </motion.div>

      <div className={`grid grid-cols-2 gap-3 ${kpis.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-3"}`}>
        {kpis.map((k, i) => {
          const cur = val(k.key);
          const prev = val(`${k.key}__prev`);
          const d = cur != null && prev ? (cur - prev) / Math.abs(prev) : null;
          return (
            <motion.div
              key={k.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 * i + 0.1, duration: 0.3 }}
              className={i === kpis.length - 1 && kpis.length % 2 === 1 ? "col-span-2 lg:col-span-1" : ""}
            >
              <Card className="gap-1 px-4 py-4">
                <div className="text-muted-foreground flex items-baseline justify-between gap-2 text-xs font-medium">
                  {k.label}
                  <DeltaPill delta={d} goodDirection={k.good} />
                </div>
                <div className="tabular text-2xl font-semibold tracking-tight">
                  <RollingNumber value={formatMetric(cur, k.format, ccy, k.format === "currency")} />
                </div>
                <div className="text-muted-foreground text-[11px]">vs {formatMetric(prev, k.format, ccy, k.format === "currency")} before</div>
              </Card>
            </motion.div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <WeeklyTrend data={data} hasRevenue={hasRevenue} />
        </div>
        <PlatformSplit data={data} hasRevenue={hasRevenue} />
      </div>

      {data.report && <ReportSummary report={data.report} />}
    </div>
  );
}

function WeeklyTrend({ data, hasRevenue }: { data: Portal; hasRevenue: boolean }) {
  const options = hasRevenue
    ? [
        { key: "revenue", label: "Revenue", format: "currency" },
        { key: "spend", label: "Spend", format: "currency" },
        { key: "roas", label: "ROAS", format: "ratio" },
      ]
    : [
        { key: "conversions", label: "Conversions", format: "number" },
        { key: "spend", label: "Spend", format: "currency" },
        { key: "cpa", label: "CPA", format: "currency2" },
      ];
  const [metric, setMetric] = useState(options[0].key);
  const m = options.find((o) => o.key === metric) ?? options[0];
  const ci = (c: string) => data.weekly.columns.indexOf(c);
  const rows = data.weekly.rows.map((r) => ({ week: r[ci("week")] as string, value: r[ci(m.key)] as number | null }));
  const ccy = data.currency;

  return (
    <Card className="gap-0 px-4 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Weekly trend</h2>
          <p className="text-muted-foreground text-xs">Last 90 days by week (Mon start); the first and last weeks may be partial</p>
        </div>
        <Tabs value={m.key} onValueChange={setMetric}>
          <TabsList className="h-8">
            {options.map((o) => (
              <TabsTrigger key={o.key} value={o.key} className="px-2.5 text-xs">
                {o.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div className="h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="portal-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="week"
              tickFormatter={(d) => formatDate(d)}
              tickLine={false}
              axisLine={{ stroke: "var(--chart-axis)" }}
              fontSize={11}
              stroke="var(--muted-foreground)"
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(v) => formatMetric(v, m.format, ccy, true)}
              tickLine={false}
              axisLine={false}
              width={56}
              fontSize={11}
              stroke="var(--muted-foreground)"
            />
            <Tooltip
              cursor={{ stroke: "var(--chart-axis)" }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="bg-popover text-popover-foreground rounded-lg border px-3 py-2 text-xs shadow-lg">
                    <div className="text-muted-foreground">Week of {formatDate(payload[0].payload.week, { day: "numeric", month: "short", year: "numeric" })}</div>
                    <div className="tabular mt-0.5 font-semibold">
                      {m.label}: {formatMetric(payload[0].value as number, m.format, ccy)}
                    </div>
                  </div>
                ) : null
              }
            />
            <Area type="monotone" dataKey="value" stroke="var(--brand)" strokeWidth={2} fill="url(#portal-fill)" isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function PlatformSplit({ data, hasRevenue }: { data: Portal; hasRevenue: boolean }) {
  const ci = (c: string) => data.platforms.columns.indexOf(c);
  const rows = data.platforms.rows.map((r) => ({
    platform: r[ci("platform")] as string,
    spend: (r[ci("spend")] as number) ?? 0,
    outcome: (r[ci(hasRevenue ? "revenue" : "conversions")] as number) ?? 0,
    eff: r[ci(hasRevenue ? "roas" : "cpa")] as number | null,
  }));
  const ts = rows.reduce((s, r) => s + r.spend, 0) || 1;
  const to = rows.reduce((s, r) => s + r.outcome, 0) || 1;
  const ccy = data.currency;
  return (
    <Card className="gap-0 px-4 py-4">
      <h2 className="text-sm font-semibold">Where the budget went</h2>
      <p className="text-muted-foreground mb-4 text-xs">Share of spend vs share of {hasRevenue ? "revenue" : "conversions"}, last 30 days</p>
      <div className="space-y-4">
        {rows.map((r) => (
          <div key={r.platform}>
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-medium">
                <PlatformIcon platform={r.platform} />
                {PLATFORM_LABEL[r.platform] ?? r.platform}
              </span>
              <span className="tabular text-muted-foreground text-xs">
                {hasRevenue ? "ROAS" : "CPA"}{" "}
                <span className="text-foreground font-semibold">{formatMetric(r.eff, hasRevenue ? "ratio" : "currency2", ccy)}</span>
              </span>
            </div>
            <ShareBar label="Spend" share={r.spend / ts} color={PLATFORM_COLOR[r.platform]} muted />
            <ShareBar label={hasRevenue ? "Revenue" : "Conv."} share={r.outcome / to} color={PLATFORM_COLOR[r.platform]} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function ShareBar({ label, share, color, muted }: { label: string; share: number; color: string; muted?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5 text-xs">
      <span className="text-muted-foreground w-14 shrink-0">{label}</span>
      <div className="bg-muted relative h-2 flex-1 overflow-hidden rounded-full">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(share * 100, 1)}%`, background: color, opacity: muted ? 0.45 : 1 }} />
      </div>
      <span className="tabular w-9 shrink-0 text-right">{(share * 100).toFixed(0)}%</span>
    </div>
  );
}

function ReportSummary({ report }: { report: NonNullable<Portal["report"]> }) {
  const ok = report.verification === "verified";
  return (
    <Card className="gap-0 px-5 py-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-semibold">Latest weekly summary · {formatRange(report.range)}</h2>
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
          style={{
            color: ok ? "var(--good-text)" : "var(--warning)",
            background: `color-mix(in oklch, ${ok ? "var(--good)" : "var(--warning)"} 14%, transparent)`,
          }}
        >
          {ok ? <CircleCheck className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
          {ok ? "Numbers verified" : "Some numbers flagged"}
        </span>
        <span className="text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs">
          {report.mode === "ai" ? <Bot className="size-3.5" /> : <FileCode2 className="size-3.5" />}
          {report.mode === "ai" ? "AI-written" : "Template, no AI"}
        </span>
      </div>
      <p className="text-lg leading-snug font-semibold tracking-tight text-balance">{report.headline}</p>
      <ul className="text-muted-foreground mt-3 space-y-1.5 text-sm">
        {report.highlights.map((h, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 inline-block size-1.5 shrink-0 rounded-full bg-[var(--brand)]" />
            <span>{h.replace(/`/g, "")}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function InvalidLink({ status, message }: { status: number; message: string }) {
  const invalid = status >= 400 && status < 500;
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="bg-muted mx-auto flex size-12 items-center justify-center rounded-full">
        <Link2Off className="text-muted-foreground size-5" />
      </div>
      <h1 className="mt-4 text-xl font-semibold tracking-tight">{invalid ? "This link isn't valid" : "We couldn't load this dashboard"}</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        {invalid
          ? "The portal link may have been mistyped or revoked. Ask your account manager for a fresh link."
          : `Please try again in a minute. (${message})`}
      </p>
    </div>
  );
}

function PortalSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-16 w-72" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}
