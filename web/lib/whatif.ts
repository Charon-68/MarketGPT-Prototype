/**
 * Budget advisor types and the client-side what-if math (AI_SPEC §6).
 *
 * The API fits a response curve per platform, outcome = a * spend^b, and returns
 * a, b and the current daily spend. Everything here is deterministic arithmetic on
 * those fitted parameters: no model is involved, so the what-if sliders can move
 * at 60 fps and every number stays reproducible.
 */

export type CurvePoint = { spend: number; outcome: number };

export type Curve = {
  platform: string;
  a: number;
  b: number;
  b_ols: number;
  shrink_weight: number; // weight on the data; (1 - w) goes to the prior
  r2: number;
  n_days: number;
  b_ci: [number | null, number | null];
  current_spend: number;
  marginal: number;
  average: number | null;
  spend_min: number;
  spend_max: number;
  confidence: Confidence;
  points: CurvePoint[];
};

export type Confidence = "high" | "medium" | "low";

export type Move = { from: string; to: string; amount_per_day: number; amount_30d?: number };

export type Advice = {
  client_id: string;
  currency: string;
  outcome: "revenue" | "conversions";
  curves: Curve[];
  moves: Move[];
  proposed_spend: Record<string, number>;
  current_spend: Record<string, number>;
  expected_delta: { per_day: number; per_30d: number; low_30d: number | null; high_30d: number | null };
  confidence: Confidence;
  win_probability: number | null;
  held_back: { moves: Move[]; win_probability: number | null; reason: string } | null;
  reasons: string[];
  caveat: string;
  constraints: { step: number; max_change: number; total_budget: string };
};

/** Mirrors PRIOR_B / PRIOR_SD in api/app/ai/advisor.py (the prior the fits are shrunk toward). */
export const PRIOR_B = 0.7;
export const PRIOR_SD = 0.1;
export const MAX_CHANGE = 0.3;

export type Params = { a: number; b: number };
export type Spend = Record<string, number>;

/** Expected daily outcome at daily spend s on one platform. */
export function outcomeAt({ a, b }: Params, s: number) {
  return s > 0 ? a * Math.pow(s, b) : 0;
}

/** d(outcome)/d(spend): the return on the next unit of spend. */
export function marginalAt({ a, b }: Params, s: number) {
  return s > 0 ? a * b * Math.pow(s, b - 1) : 0;
}

export function totalOutcome(curves: Pick<Curve, "platform" | "a" | "b">[], spend: Spend) {
  return curves.reduce((sum, c) => sum + outcomeAt(c, spend[c.platform] ?? 0), 0);
}

export function totalSpend(spend: Spend) {
  return Object.values(spend).reduce((s, v) => s + v, 0);
}

export function bounds(current: number, maxChange = MAX_CHANGE): [number, number] {
  return [current * (1 - maxChange), current * (1 + maxChange)];
}

/**
 * Set one platform's spend and, if budget-neutral, push the difference onto the
 * other platforms in proportion to their current spend, respecting each one's
 * ±30% box. If the others hit their limits, the moved platform is clamped back so
 * the total never changes.
 */
export function setSpend(
  curves: Pick<Curve, "platform" | "current_spend">[],
  spend: Spend,
  platform: string,
  value: number,
  budgetNeutral: boolean,
  maxChange = MAX_CHANGE,
): Spend {
  const base = Object.fromEntries(curves.map((c) => [c.platform, c.current_spend]));
  const [lo, hi] = bounds(base[platform], maxChange);
  const next: Spend = { ...spend, [platform]: clamp(value, lo, hi) };
  if (!budgetNeutral || curves.length < 2) return next;

  const target = totalSpend(spend);
  let remaining = target - totalSpend(next); // what the others must absorb (+ = give them more)
  const others = curves.map((c) => c.platform).filter((p) => p !== platform);
  for (let iter = 0; iter < 6 && Math.abs(remaining) > 1e-6; iter++) {
    const free = others.filter((p) => {
      const [l, h] = bounds(base[p], maxChange);
      return remaining > 0 ? next[p] < h - 1e-9 : next[p] > l + 1e-9;
    });
    if (!free.length) break;
    const weight = free.reduce((s, p) => s + base[p], 0);
    let absorbed = 0;
    for (const p of free) {
      const [l, h] = bounds(base[p], maxChange);
      const want = next[p] + (remaining * base[p]) / weight;
      const got = clamp(want, l, h);
      absorbed += got - next[p];
      next[p] = got;
    }
    remaining -= absorbed;
  }
  // Others are saturated: give the leftover back to the platform being dragged.
  if (Math.abs(remaining) > 1e-6) next[platform] += remaining;
  return next;
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** Smooth curve samples across a spend window, for drawing the fitted line. */
export function sampleCurve(p: Params, from: number, to: number, n = 60): CurvePoint[] {
  const out: CurvePoint[] = [];
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n;
    out.push({ spend: s, outcome: outcomeAt(p, s) });
  }
  return out;
}

/** The x-window a platform's chart shows: the observed data plus the ±30% box. */
export function spendWindow(c: Pick<Curve, "spend_min" | "spend_max" | "current_spend">): [number, number] {
  const [lo, hi] = bounds(c.current_spend);
  const min = Math.min(c.spend_min, lo);
  const max = Math.max(c.spend_max, hi);
  const pad = (max - min) * 0.04;
  return [Math.max(0, min - pad), max + pad];
}

export type WhatIf = {
  spend: Spend;
  outcomePerDay: number;
  baselinePerDay: number;
  deltaPerDay: number;
  delta30d: number;
  spendDeltaPerDay: number;
  perPlatform: { platform: string; spend: number; base: number; outcome: number; baseOutcome: number; marginal: number }[];
};

export function evaluate(curves: Curve[], spend: Spend): WhatIf {
  const base = Object.fromEntries(curves.map((c) => [c.platform, c.current_spend]));
  const outcomePerDay = totalOutcome(curves, spend);
  const baselinePerDay = totalOutcome(curves, base);
  const deltaPerDay = outcomePerDay - baselinePerDay;
  return {
    spend,
    outcomePerDay,
    baselinePerDay,
    deltaPerDay,
    delta30d: deltaPerDay * 30,
    spendDeltaPerDay: totalSpend(spend) - totalSpend(base),
    perPlatform: curves.map((c) => ({
      platform: c.platform,
      spend: spend[c.platform],
      base: c.current_spend,
      outcome: outcomeAt(c, spend[c.platform]),
      baseOutcome: outcomeAt(c, c.current_spend),
      marginal: marginalAt(c, spend[c.platform]),
    })),
  };
}

/** Shrinkage in words: how much of the estimate comes from this platform's data vs the prior. */
export function shrinkageSummary(c: Pick<Curve, "b" | "b_ols" | "shrink_weight">) {
  const dataPct = Math.round(c.shrink_weight * 100);
  const priorPct = 100 - dataPct;
  const noisy = c.shrink_weight < 0.25 ? "very noisy" : c.shrink_weight < 0.5 ? "noisy" : "fairly informative";
  return { dataPct, priorPct, noisy };
}
