"use client";

import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatDate, formatMetric, formatMoney, PLATFORM_COLOR } from "@/lib/format";

import { formatValue } from "./facts";
import { SEVERITY } from "./severity";
import type { Alert, SeriesPoint } from "./types";

/**
 * The metric's daily series in the platform's colour, the rolling baseline as a dashed
 * line, and the flagged window shaded with the flagged days marked.
 */
export function AlertChart({ alert, height = 168 }: { alert: Alert; height?: number }) {
  const color = PLATFORM_COLOR[alert.platform] ?? "var(--brand)";
  const sev = SEVERITY[alert.severity] ?? SEVERITY.medium;
  const data = alert.series;
  const tick = (v: number) =>
    alert.format === "ratio" ? `${Number(v.toFixed(1))}x` : alert.format === "pct" ? `${Number((v * 100).toFixed(2))}%` : alert.format.startsWith("currency") ? formatMoney(v, alert.currency, { compact: true }) : formatMetric(v, alert.format, alert.currency, true);

  return (
    <div style={{ height }} role="img" aria-label={`${alert.metric_label} daily series with 28-day baseline; flagged ${formatDate(alert.start)} to ${formatDate(alert.end)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeOpacity={0.6} />
          <XAxis
            dataKey="date"
            tickFormatter={(d) => formatDate(d)}
            tickLine={false}
            axisLine={{ stroke: "var(--chart-axis)" }}
            minTickGap={40}
            fontSize={10}
            stroke="var(--muted-foreground)"
          />
          <YAxis tickFormatter={tick} tickLine={false} axisLine={false} width={44} fontSize={10} stroke="var(--muted-foreground)" tickCount={3} domain={["auto", "auto"]} />
          {alert.start === alert.end ? (
            // A one-day window has no width on a category axis: mark the day with a soft band instead.
            <ReferenceLine x={alert.start} stroke={sev.color} strokeOpacity={0.22} strokeWidth={10} />
          ) : (
            <ReferenceArea x1={alert.start} x2={alert.end} fill={sev.color} fillOpacity={0.1} stroke={sev.color} strokeOpacity={0.25} ifOverflow="extendDomain" />
          )}
          <Tooltip content={<SeriesTooltip alert={alert} />} cursor={{ stroke: "var(--chart-axis)" }} />
          <Line
            type="monotone"
            dataKey="baseline"
            stroke="var(--muted-foreground)"
            strokeDasharray="4 3"
            strokeWidth={1.25}
            dot={false}
            isAnimationActive={false}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={1.75}
            isAnimationActive={false}
            connectNulls
            dot={(p: { cx?: number; cy?: number; payload?: SeriesPoint; index?: number }) =>
              p.payload?.flagged && p.cx !== undefined && p.cy !== undefined ? (
                <circle key={`d${p.index}`} cx={p.cx} cy={p.cy} r={2.75} fill={color} stroke="var(--card)" strokeWidth={1.25} />
              ) : (
                <g key={`d${p.index}`} />
              )
            }
            activeDot={{ r: 3.5, stroke: "var(--card)", strokeWidth: 1.5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function SeriesTooltip({ active, payload, alert }: { active?: boolean; payload?: { payload: SeriesPoint }[]; alert: Alert }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="bg-popover text-popover-foreground min-w-40 rounded-lg border px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 flex items-center justify-between gap-3 font-medium">
        {formatDate(p.date, { weekday: "short", day: "numeric", month: "short" })}
        {p.flagged && <span className="text-muted-foreground text-[10px] font-normal tracking-wide uppercase">flagged</span>}
      </div>
      <div className="flex justify-between gap-4 py-0.5">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-3 rounded" style={{ background: PLATFORM_COLOR[alert.platform] }} aria-hidden />
          {alert.metric_label}
        </span>
        <span className="tabular font-medium">{formatValue(p.value, alert.format, alert.currency)}</span>
      </div>
      <div className="flex justify-between gap-4 py-0.5">
        <span className="flex items-center gap-1.5">
          <span className="border-muted-foreground inline-block w-3 border-t border-dashed" aria-hidden />
          Baseline
        </span>
        <span className="tabular text-muted-foreground">{formatValue(p.baseline, alert.format, alert.currency)}</span>
      </div>
    </div>
  );
}
