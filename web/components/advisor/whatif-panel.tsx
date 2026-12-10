"use client";

import { RotateCcw, Sparkles } from "lucide-react";

import { PlatformIcon } from "@/components/app/platform-icon";
import { ResponseCurve } from "@/components/advisor/response-curve";
import { AnimatedNumber, ConfidenceBadge, fmtOutcome, money, signed } from "@/components/advisor/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { PLATFORM_LABEL } from "@/lib/format";
import { type Advice, bounds, evaluate, setSpend, type Spend } from "@/lib/whatif";
import { cn } from "@/lib/utils";

export function WhatIfPanel({
  advice,
  spend,
  onSpend,
  budgetNeutral,
  onBudgetNeutral,
}: {
  advice: Advice;
  spend: Spend;
  onSpend: (s: Spend) => void;
  budgetNeutral: boolean;
  onBudgetNeutral: (v: boolean) => void;
}) {
  const ccy = advice.currency;
  const out = advice.outcome;
  const result = evaluate(advice.curves, spend);
  const recommended = evaluate(advice.curves, advice.proposed_spend);
  const fmt = (v: number) => fmtOutcome(v, out, ccy, true);
  const isCurrent = advice.curves.every((c) => Math.abs(spend[c.platform] - c.current_spend) < 1e-6);
  const isProposed = advice.curves.every((c) => Math.abs(spend[c.platform] - (advice.proposed_spend[c.platform] ?? c.current_spend)) < 1e-6);
  // Scale for the delta bar: the larger of the recommendation's gain and what's on screen now.
  const scale = Math.max(Math.abs(recommended.delta30d), Math.abs(result.delta30d), 1);

  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Response curves and what-if</h2>
          <p className="text-muted-foreground text-xs">
            Drag a platform&apos;s daily spend (±{Math.round(advice.constraints.max_change * 100)}% of today). Expected {out} comes
            from each fitted curve, computed in your browser.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1">
            <Switch id="budget-neutral" checked={budgetNeutral} onCheckedChange={onBudgetNeutral} size="sm" />
            <Label htmlFor="budget-neutral" className="text-xs font-medium">
              Budget-neutral
            </Label>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={isProposed || !advice.moves.length}
            onClick={() => onSpend({ ...advice.proposed_spend })}
          >
            <Sparkles /> Recommendation
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={isCurrent}
            onClick={() => onSpend(Object.fromEntries(advice.curves.map((c) => [c.platform, c.current_spend])))}
          >
            <RotateCcw /> Reset
          </Button>
        </div>
      </div>

      {/* Live result */}
      <div className="grid gap-4 border-b px-4 py-4 sm:grid-cols-3">
        <div>
          <div className="text-muted-foreground text-xs font-medium">Expected {out}, next 30 days vs today</div>
          <div
            className={cn(
              "mt-0.5 text-2xl font-semibold tracking-tight",
              result.delta30d > 1e-6 && "text-[var(--good-text)]",
              result.delta30d < -1e-6 && "text-[var(--critical)]",
            )}
          >
            <AnimatedNumber value={result.delta30d} format={(v) => signed(v, fmt)} />
          </div>
          <DeltaBar value={result.delta30d} marker={recommended.delta30d} scale={scale} showMarker={advice.moves.length > 0} />
        </div>
        <div>
          <div className="text-muted-foreground text-xs font-medium">Daily spend change</div>
          <div className="mt-0.5 text-2xl font-semibold tracking-tight">
            <AnimatedNumber value={result.spendDeltaPerDay} format={(v) => signed(Math.abs(v) < 0.5 ? 0 : v, (x) => money(x, ccy))} />
          </div>
          <div className="text-muted-foreground mt-1 text-xs">
            {budgetNeutral ? "Budget-neutral: other platforms absorb the change" : "Free mode: total budget can change"}
          </div>
        </div>
        <div>
          <div className="text-muted-foreground text-xs font-medium">
            {out === "revenue" ? "Blended ROAS (expected)" : "Expected conversions / day"}
          </div>
          <div className="mt-0.5 text-2xl font-semibold tracking-tight">
            {out === "revenue" ? (
              <AnimatedNumber
                value={result.outcomePerDay / Math.max(1, Object.values(spend).reduce((a, b) => a + b, 0))}
                format={(v) => `${v.toFixed(2)}x`}
              />
            ) : (
              <AnimatedNumber value={result.outcomePerDay} format={(v) => v.toFixed(1)} />
            )}
          </div>
          <div className="text-muted-foreground mt-1 text-xs">
            today {out === "revenue"
              ? `${(result.baselinePerDay / Math.max(1, advice.curves.reduce((a, c) => a + c.current_spend, 0))).toFixed(2)}x`
              : result.baselinePerDay.toFixed(1)}
          </div>
        </div>
      </div>

      <div className="grid gap-px bg-[var(--border)] sm:grid-cols-2 xl:grid-cols-3">
        {advice.curves.map((c) => {
          const [lo, hi] = bounds(c.current_spend, advice.constraints.max_change);
          const pp = result.perPlatform.find((p) => p.platform === c.platform)!;
          const changePct = (pp.spend - c.current_spend) / c.current_spend;
          return (
            <div key={c.platform} className="bg-card min-w-0 p-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <PlatformIcon platform={c.platform} />
                  {PLATFORM_LABEL[c.platform] ?? c.platform}
                </span>
                <ConfidenceBadge level={c.confidence} prefix="fit" />
              </div>
              <div className="text-muted-foreground mb-1 text-[11px]">
                b = {c.b.toFixed(2)} · R² {c.r2.toFixed(2)} · {c.n_days} days · {out} per day vs spend per day
              </div>
              <ResponseCurve
                curve={c}
                proposed={advice.proposed_spend[c.platform] ?? c.current_spend}
                whatIf={pp.spend}
                outcome={out}
                currency={ccy}
              />
              <div className="mt-3">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="tabular text-sm font-semibold">{money(pp.spend, ccy)}/day</span>
                  <span
                    className={cn(
                      "tabular text-xs",
                      Math.abs(changePct) < 0.001 ? "text-muted-foreground" : changePct > 0 ? "text-[var(--good-text)]" : "text-[var(--serious)]",
                    )}
                  >
                    {Math.abs(changePct) < 0.001 ? "today's spend" : `${changePct > 0 ? "+" : "−"}${Math.abs(changePct * 100).toFixed(0)}% vs today`}
                  </span>
                </div>
                <Slider
                  aria-label={`${PLATFORM_LABEL[c.platform]} daily spend`}
                  min={lo}
                  max={hi}
                  step={(hi - lo) / 120}
                  value={[pp.spend]}
                  onValueChange={([v]) => onSpend(setSpend(advice.curves, spend, c.platform, v, budgetNeutral, advice.constraints.max_change))}
                />
                <div className="text-muted-foreground tabular mt-1.5 flex justify-between text-[10px]">
                  <span>{money(lo, ccy, true)}</span>
                  <span title="Return on the next unit of spend at this level: a·b·s^(b−1)">
                    {out === "revenue" ? "marginal ROAS " : "extra conv. per 1k "}
                    <span className="text-foreground font-medium">
                      {out === "revenue" ? `${pp.marginal.toFixed(2)}x` : (pp.marginal * 1000).toFixed(2)}
                    </span>
                  </span>
                  <span>{money(hi, ccy, true)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-2 border-t px-4 py-2.5 text-[11px]">
        <span className="flex items-center gap-1.5">
          <span className="bg-muted-foreground/60 inline-block size-1.5 rounded-full" /> Observed day (anomaly and promo days excluded)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-muted-foreground inline-block h-0.5 w-4 rounded" /> Pooled fit a·s<sup>b</sup>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="border-foreground bg-card inline-block size-2.5 rounded-full border-[1.5px]" /> Today
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-foreground inline-block size-2.5 rounded-full" /> Recommended
        </span>
        <span className="flex items-center gap-1.5">
          <span className="border-foreground/60 inline-block h-3 border-l border-dashed" /> What-if
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-foreground/10 inline-block h-2.5 w-4 rounded-sm" /> ±30% window
        </span>
      </div>
    </Card>
  );
}

/** Diverging bar from zero; the tick marks where the recommendation lands. */
function DeltaBar({ value, marker, scale, showMarker }: { value: number; marker: number; scale: number; showMarker: boolean }) {
  const w = (Math.min(Math.abs(value), scale) / scale) * 50;
  return (
    <div className="bg-muted relative mt-2 h-1.5 rounded-full" aria-hidden>
      <div className="absolute top-[-3px] bottom-[-3px] left-1/2 w-px bg-[var(--chart-axis)]" />
      <div
        className="absolute inset-y-0 rounded-full transition-[left,width] duration-200"
        style={{
          left: value >= 0 ? "50%" : `${50 - w}%`,
          width: `${w}%`,
          background: value >= 0 ? "var(--good)" : "var(--critical)",
        }}
      />
      {showMarker && (
        <div
          className="bg-foreground absolute top-[-4px] bottom-[-4px] w-0.5 rounded"
          style={{ left: `${50 + (Math.max(-scale, Math.min(scale, marker)) / scale) * 50}%` }}
          title="Recommendation"
        />
      )}
    </div>
  );
}
