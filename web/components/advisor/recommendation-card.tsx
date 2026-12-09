"use client";

import { ArrowRight, FlaskConical, Info, PauseCircle, Scale, SlidersHorizontal } from "lucide-react";
import { motion } from "motion/react";

import { PlatformIcon } from "@/components/app/platform-icon";
import { ConfidenceBadge, fmtOutcome, money, signed } from "@/components/advisor/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PLATFORM_LABEL } from "@/lib/format";
import type { Advice, Move } from "@/lib/whatif";

export function RecommendationCard({ advice, onLoad }: { advice: Advice; onLoad: () => void }) {
  const ccy = advice.currency;
  const d = advice.expected_delta;
  const held = advice.held_back;

  if (held) return <HoldCard advice={advice} />;

  if (!advice.moves.length) {
    return (
      <Card className="gap-2 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Scale className="text-muted-foreground size-4" /> Keep the current split
        </div>
        <p className="text-muted-foreground text-sm">
          Marginal returns are within 2% of each other across platforms, so moving money would not clearly help. Use the
          what-if sliders below to explore anyway.
        </p>
        <Caveat text={advice.caveat} />
      </Card>
    );
  }

  return (
    <Card className="relative gap-0 overflow-hidden p-0">
      <div className="brand-glow pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative grid gap-6 p-5 lg:grid-cols-[1.25fr_1fr] lg:gap-8">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Recommendation</span>
            <ConfidenceBadge level={advice.confidence} />
          </div>
          <ul className="space-y-2.5">
            {advice.moves.map((m, i) => (
              <MoveLine key={i} move={m} ccy={ccy} index={i} />
            ))}
          </ul>
          <p className="text-muted-foreground mt-3 text-xs">
            Total budget unchanged · each platform kept within ±{Math.round(advice.constraints.max_change * 100)}% of today · moved in{" "}
            {Math.round(advice.constraints.step * 100)}% steps toward the higher marginal return.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={onLoad}>
              <SlidersHorizontal /> Load into what-if
            </Button>
          </div>
        </div>

        <div className="border-border/60 min-w-0 lg:border-l lg:pl-8">
          <div className="text-muted-foreground text-xs font-medium">Expected {advice.outcome}, next 30 days</div>
          <div className="tabular mt-1 text-3xl font-semibold tracking-tight text-[var(--good-text)]">
            {signed(d.per_30d, (v) => fmtOutcome(v, advice.outcome, ccy, true))}
          </div>
          {d.low_30d !== null && d.high_30d !== null && (
            <RangeBar low={d.low_30d} mid={d.per_30d} high={d.high_30d} format={(v) => fmtOutcome(v, advice.outcome, ccy, true)} />
          )}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat
              label="Win probability"
              value={advice.win_probability !== null ? `${Math.round(advice.win_probability * 100)}%` : "–"}
              hint="Share of 200 bootstrap curve draws in which the move helps"
              bar={advice.win_probability ?? 0}
            />
            <Stat
              label="Per day"
              value={signed(d.per_day, (v) => fmtOutcome(v, advice.outcome, ccy, true))}
              hint={`Point estimate of extra ${advice.outcome} per day`}
            />
          </div>
        </div>
      </div>
      <div className="bg-muted/40 relative border-t px-5 py-3">
        <Caveat text={advice.caveat} />
      </div>
    </Card>
  );
}

function MoveLine({ move, ccy, index }: { move: Move; ccy: string; index: number }) {
  return (
    <motion.li
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: 0.08 * index, duration: 0.3 }}
      className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-base leading-snug font-semibold tracking-tight sm:text-xl"
    >
      <span>
        Move <span className="tabular">{money(move.amount_per_day, ccy)}/day</span>
      </span>
      <span className="flex items-center gap-2">
        <span className="text-muted-foreground font-normal">from</span>
        <PlatformChip platform={move.from} />
        <ArrowRight className="text-muted-foreground size-4" aria-label="to" />
        <PlatformChip platform={move.to} />
      </span>
      {move.amount_30d !== undefined && (
        <span className="text-muted-foreground w-full text-xs font-normal sm:ml-1 sm:w-auto">
          ≈ {money(move.amount_30d, ccy, true)} over 30 days
        </span>
      )}
    </motion.li>
  );
}

export function PlatformChip({ platform }: { platform: string }) {
  return (
    <span className="bg-muted/70 inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-sm font-medium">
      <PlatformIcon platform={platform} />
      {PLATFORM_LABEL[platform] ?? platform}
    </span>
  );
}

/** 10th–90th percentile interval with the point estimate and a zero reference. */
function RangeBar({ low, mid, high, format }: { low: number; mid: number; high: number; format: (v: number) => string }) {
  const lo = Math.min(low, 0);
  const hi = Math.max(high, 0);
  const span = hi - lo || 1;
  const pos = (v: number) => `${((v - lo) / span) * 100}%`;
  return (
    <div className="mt-3">
      <div className="relative h-6">
        <div className="bg-muted absolute inset-x-0 top-1/2 h-px -translate-y-1/2" />
        <div className="absolute top-0 bottom-0 w-px bg-[var(--chart-axis)]" style={{ left: pos(0) }} title="zero" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full"
          style={{ left: pos(low), width: `calc(${pos(high)} - ${pos(low)})`, background: "color-mix(in oklch, var(--good) 45%, transparent)" }}
        />
        <div
          className="border-card absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-[var(--good)]"
          style={{ left: pos(mid) }}
        />
      </div>
      <div className="text-muted-foreground tabular flex justify-between text-[11px]">
        <span>{format(low)} low</span>
        <span>likely range (10th–90th pct.)</span>
        <span>{format(high)} high</span>
      </div>
    </div>
  );
}

function Stat({ label, value, hint, bar }: { label: string; value: string; hint: string; bar?: number }) {
  return (
    <div className="bg-background/60 rounded-lg border p-3" title={hint}>
      <div className="text-muted-foreground text-[11px] font-medium">{label}</div>
      <div className="tabular mt-0.5 text-lg font-semibold">{value}</div>
      {bar !== undefined && (
        <div className="bg-muted mt-1.5 h-1 overflow-hidden rounded-full">
          <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${bar * 100}%` }} />
        </div>
      )}
    </div>
  );
}

function Caveat({ text }: { text: string }) {
  return (
    <p className="text-muted-foreground flex gap-2 text-xs leading-relaxed">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{text}</span>
    </p>
  );
}

function HoldCard({ advice }: { advice: Advice }) {
  const held = advice.held_back!;
  const ccy = advice.currency;
  return (
    <Card className="gap-0 overflow-hidden border-[var(--warning)]/40 p-0 ring-[var(--warning)]/30">
      <div className="grid gap-6 p-5 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
              style={{ color: "var(--warning)", background: "color-mix(in oklch, var(--warning) 14%, transparent)" }}
            >
              <PauseCircle className="size-3" aria-hidden /> Hold and test
            </span>
          </div>
          <h3 className="text-xl font-semibold tracking-tight">Hold budgets and run a holdout test before moving money</h3>
          <p className="text-muted-foreground mt-2 text-sm">{held.reason}</p>
          <div className="mt-4 space-y-1.5">
            <div className="text-muted-foreground text-xs font-medium">The shift we are not confident in</div>
            {held.moves.map((m, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="tabular">{money(m.amount_per_day, ccy)}/day</span>
                <PlatformChip platform={m.from} />
                <ArrowRight className="text-muted-foreground size-3.5" aria-label="to" />
                <PlatformChip platform={m.to} />
              </div>
            ))}
          </div>
        </div>
        <div className="lg:border-l lg:pl-8">
          <div className="text-muted-foreground text-xs font-medium">Win probability</div>
          <div className="tabular mt-1 text-3xl font-semibold">
            {held.win_probability !== null ? `${Math.round(held.win_probability * 100)}%` : "–"}
          </div>
          <p className="text-muted-foreground mt-1 text-xs">Needs ≥ 80% of bootstrap draws to recommend a move.</p>
          <div className="mt-4 flex items-start gap-2 rounded-lg border p-3 text-sm">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-[var(--brand)]" />
            <span>Suggested next step: a geo or holdout test on the receiving platform, then re-run the advisor on the result.</span>
          </div>
        </div>
      </div>
      <div className="bg-muted/40 border-t px-5 py-3">
        <Caveat text={advice.caveat} />
      </div>
    </Card>
  );
}
