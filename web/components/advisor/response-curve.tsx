"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { fmtOutcome, money } from "@/components/advisor/shared";
import { PLATFORM_COLOR } from "@/lib/format";
import { bounds, type Curve, outcomeAt, sampleCurve, spendWindow } from "@/lib/whatif";

/**
 * One platform's fitted response curve: daily observations (dots), the pooled fit
 * a·s^b (line), the ±30% box the advisor may move within (shaded), and markers for
 * today's spend, the recommendation and the what-if slider. One measure, one axis.
 */
export function ResponseCurve({
  curve,
  proposed,
  whatIf,
  outcome,
  currency,
  height = 200,
}: {
  curve: Curve;
  proposed: number;
  whatIf: number;
  outcome: string;
  currency: string;
  height?: number;
}) {
  const color = PLATFORM_COLOR[curve.platform] ?? "var(--muted-foreground)";
  const [x0, x1] = spendWindow(curve);
  const [boxLo, boxHi] = bounds(curve.current_spend);
  const line = useMemo(() => sampleCurve(curve, x0, x1, 48), [curve, x0, x1]);
  const ys = [...curve.points.map((p) => p.outcome), ...line.map((p) => p.outcome)];
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const yPad = (yMax - yMin) * 0.08;
  const moved = Math.abs(whatIf - curve.current_spend) > curve.current_spend * 0.002;
  const showProposed = Math.abs(proposed - curve.current_spend) > curve.current_spend * 0.002;

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <ReferenceArea x1={boxLo} x2={boxHi} fill="var(--foreground)" fillOpacity={0.035} stroke="none" ifOverflow="hidden" />
          <XAxis
            type="number"
            dataKey="spend"
            domain={[x0, x1]}
            allowDataOverflow
            tickFormatter={(v) => money(v, currency, true)}
            tickLine={false}
            axisLine={{ stroke: "var(--chart-axis)" }}
            fontSize={10}
            stroke="var(--muted-foreground)"
            tickCount={5}
          />
          <YAxis
            type="number"
            dataKey="outcome"
            domain={[Math.max(0, yMin - yPad), yMax + yPad]}
            allowDataOverflow
            tickFormatter={(v) => fmtOutcome(v, outcome, currency, true)}
            tickLine={false}
            axisLine={false}
            width={52}
            fontSize={10}
            stroke="var(--muted-foreground)"
            tickCount={4}
          />
          <Tooltip
            cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "3 3" }}
            content={<CurveTooltip outcome={outcome} currency={currency} />}
            isAnimationActive={false}
          />
          <Scatter
            name="Daily"
            data={curve.points}
            fill={color}
            fillOpacity={0.4}
            shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2.4} fill={color} fillOpacity={0.45} />}
            isAnimationActive={false}
          />
          <Line
            name="Fit"
            data={line}
            dataKey="outcome"
            type="monotone"
            stroke={color}
            strokeWidth={2}
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
          {moved && <ReferenceLine x={whatIf} stroke="var(--foreground)" strokeOpacity={0.5} strokeDasharray="3 3" ifOverflow="hidden" />}
          <ReferenceDot
            x={curve.current_spend}
            y={outcomeAt(curve, curve.current_spend)}
            r={5}
            fill="var(--card)"
            stroke="var(--foreground)"
            strokeWidth={1.5}
            ifOverflow="hidden"
          />
          {showProposed && (
            <ReferenceDot
              x={proposed}
              y={outcomeAt(curve, proposed)}
              r={5}
              fill="var(--foreground)"
              stroke="var(--card)"
              strokeWidth={1.5}
              ifOverflow="hidden"
            />
          )}
          {moved && (
            <ReferenceDot x={whatIf} y={outcomeAt(curve, whatIf)} r={4} fill={color} stroke="var(--foreground)" strokeWidth={1.5} ifOverflow="hidden" />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

type TipProps = {
  active?: boolean;
  payload?: { name?: string; payload: { spend: number; outcome: number } }[];
  outcome: string;
  currency: string;
};

function CurveTooltip({ active, payload, outcome, currency }: TipProps) {
  if (!active || !payload?.length) return null;
  const item = payload.find((p) => p.name === "Daily") ?? payload[0];
  const isDay = item.name === "Daily";
  const { spend, outcome: y } = item.payload;
  return (
    <div className="bg-popover text-popover-foreground rounded-lg border px-3 py-2 text-xs shadow-lg">
      <div className="text-muted-foreground mb-1">{isDay ? "Observed day" : "Fitted curve"}</div>
      <div className="flex justify-between gap-4">
        <span>Spend / day</span>
        <span className="tabular font-medium">{money(spend, currency)}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="capitalize">{outcome}</span>
        <span className="tabular font-medium">{fmtOutcome(y, outcome, currency, false)}</span>
      </div>
      {spend > 0 && outcome === "revenue" && (
        <div className="text-muted-foreground flex justify-between gap-4">
          <span>ROAS</span>
          <span className="tabular">{(y / spend).toFixed(2)}x</span>
        </div>
      )}
    </div>
  );
}
