"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatMetric, formatMoney, PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";

import { columnLabel, formatCell, formatForColumn } from "./columns";
import type { ChartSpec, ToolCall } from "./types";

const FALLBACK = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const MAX_SERIES = 5;
const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

type Row = Record<string, string | number | null>;

/**
 * Auto-chart from the model's chart spec. One measure at a time (no dual axes): if the
 * spec names several y columns, tabs switch between them. Platforms keep their fixed colours.
 */
export function AnswerChart({ spec, calls, currency }: { spec: ChartSpec; calls: ToolCall[]; currency: string }) {
  const call = calls.find((c) => c.id === spec.source_call) ?? calls.find((c) => c.columns?.length);
  const cols = call?.columns ?? [];
  const ys = spec.y.filter((y) => cols.includes(y));
  const [yKey, setY] = useState(ys[0]);
  const y = ys.includes(yKey) ? yKey : ys[0];

  const model = (() => {
    if (!call?.rows?.length || !spec.x || !cols.includes(spec.x) || !y) return null;
    const xi = cols.indexOf(spec.x);
    const yi = cols.indexOf(y);
    const si = spec.series && cols.includes(spec.series) ? cols.indexOf(spec.series) : -1;
    const byX = new Map<string, Row>();
    const totals = new Map<string, number>();
    for (const r of call.rows) {
      const x = String(r[xi]);
      const key = si >= 0 ? String(r[si]) : y;
      const v = typeof r[yi] === "number" ? (r[yi] as number) : null;
      const row = byX.get(x) ?? { x };
      row[key] = v;
      byX.set(x, row);
      totals.set(key, (totals.get(key) ?? 0) + Math.abs(v ?? 0));
    }
    let series = [...totals.keys()];
    const platformOrder = ["meta", "google", "tiktok"];
    if (series.every((s) => platformOrder.includes(s))) series = platformOrder.filter((p) => series.includes(p));
    else series = series.sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0)).slice(0, MAX_SERIES);
    let rows = [...byX.values()];
    if (rows.every((r) => isDate(r.x))) rows = rows.sort((a, b) => String(a.x).localeCompare(String(b.x)));
    return { rows, series, dated: rows.every((r) => isDate(r.x)) };
  })();

  if (!model || spec.type === "none") return null;
  const fmt = formatForColumn(y);
  const color = (s: string, i: number) => PLATFORM_COLOR[s] ?? FALLBACK[i % FALLBACK.length];
  const label = (s: string) => (s === y ? columnLabel(y) : (PLATFORM_LABEL[s] ?? s));
  const tick = (v: number) => (fmt === "ratio" ? `${Number(v.toFixed(1))}x` : fmt === "pct" ? `${Number((v * 100).toFixed(1))}%` : fmt.startsWith("currency") ? formatMoney(v, currency, { compact: true }) : formatMetric(v, fmt, currency, true));
  const xTick = (v: string) => (isDate(v) ? formatDate(v) : (PLATFORM_LABEL[v] ?? (v.length > 14 ? `${v.slice(0, 13)}…` : v)));
  const asLine = spec.type === "line" && model.dated;
  const common = { data: model.rows, margin: { top: 8, right: 8, left: 0, bottom: 0 } };
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
      <XAxis dataKey="x" tickFormatter={xTick} tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} minTickGap={24} fontSize={11} stroke="var(--muted-foreground)" />
      <YAxis tickFormatter={tick} tickLine={false} axisLine={false} width={52} fontSize={11} stroke="var(--muted-foreground)" />
      <Tooltip
        content={<ChartTooltip series={model.series} nameOf={label} fmt={fmt} currency={currency} xCol={spec.x ?? ""} />}
        cursor={asLine ? { stroke: "var(--chart-axis)" } : { fill: "var(--muted)", opacity: 0.4 }}
      />
    </>
  );

  return (
    <figure className="bg-card/40 rounded-xl border p-3">
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium">
          {columnLabel(y)}
          {spec.series && <span className="text-muted-foreground font-normal"> by {spec.series}</span>}
          {spec.x && !model.dated && <span className="text-muted-foreground font-normal"> per {spec.x}</span>}
        </span>
        {ys.length > 1 && (
          <Tabs value={y} onValueChange={setY}>
            <TabsList className="h-7">
              {ys.map((k) => (
                <TabsTrigger key={k} value={k} className="px-2 text-[11px]">
                  {columnLabel(k)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
      </figcaption>
      <div className="h-[220px]" role="img" aria-label={`${asLine ? "Line" : "Bar"} chart of ${columnLabel(y)}${spec.series ? ` by ${spec.series}` : ""}`}>
        <ResponsiveContainer width="100%" height="100%">
          {asLine ? (
            <LineChart {...common}>
              {axes}
              {model.series.map((s, i) => (
                <Line key={s} type="monotone" dataKey={s} stroke={color(s, i)} strokeWidth={1.75} dot={false} isAnimationActive={false} connectNulls />
              ))}
            </LineChart>
          ) : (
            <BarChart {...common} barCategoryGap="24%">
              {axes}
              {model.series.map((s, i) => (
                <Bar key={s} dataKey={s} fill={color(s, i)} radius={[3, 3, 0, 0]} maxBarSize={spec.series ? 28 : 56} isAnimationActive={false}>
                  {/* One measure across platforms: colour follows the platform. */}
                  {!spec.series && spec.x === "platform" && model.rows.map((r) => <Cell key={String(r.x)} fill={PLATFORM_COLOR[String(r.x)] ?? color(s, i)} />)}
                </Bar>
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {(model.series.length > 1 || spec.series) && (
        <div className="text-muted-foreground mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {model.series.map((s, i) => (
            <span key={s} className="flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full" style={{ background: color(s, i) }} aria-hidden />
              {label(s)}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

type TooltipProps = {
  active?: boolean;
  payload?: { dataKey: string; value: number | null; payload: Row; color?: string }[];
  series: string[];
  nameOf: (s: string) => string;
  fmt: string;
  currency: string;
  xCol: string;
};

function ChartTooltip({ active, payload, series, nameOf, fmt, currency, xCol }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-popover text-popover-foreground min-w-40 rounded-lg border px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-medium">{formatCell(row.x, xCol, currency)}</div>
      {series.map((s) => (
        <div key={s} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2 rounded-full" style={{ background: payload.find((p) => p.dataKey === s)?.color ?? PLATFORM_COLOR[s] }} aria-hidden />
            {nameOf(s)}
          </span>
          <span className="tabular font-medium">{formatMetric(row[s] as number, fmt, currency)}</span>
        </div>
      ))}
    </div>
  );
}
