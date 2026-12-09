"use client";

import { ChevronDown, Info } from "lucide-react";

import { PlatformIcon } from "@/components/app/platform-icon";
import { SectionTitle } from "@/components/app/page-header";
import { ConfidenceBadge } from "@/components/advisor/shared";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";
import { type Advice, PRIOR_B, PRIOR_SD, shrinkageSummary } from "@/lib/whatif";

/** Why the advisor says what it says: per-platform evidence, and shrinkage in plain words. */
export function WhySection({ advice, mae }: { advice: Advice; mae?: { pooled: number; unpooled: number } | null }) {
  const curves = [...advice.curves].sort((a, b) => b.marginal - a.marginal);
  const out = advice.outcome;
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle hint="Ordered by marginal return: money flows from the bottom row toward the top">Why</SectionTitle>
        <ol className="divide-y">
          {curves.map((c, i) => {
            const s = shrinkageSummary(c);
            const color = PLATFORM_COLOR[c.platform];
            return (
              <li key={c.platform} className="grid gap-3 py-4 first:pt-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground tabular w-4 text-xs">{i + 1}</span>
                    <PlatformIcon platform={c.platform} />
                    <span className="text-sm font-semibold">{PLATFORM_LABEL[c.platform] ?? c.platform}</span>
                    <ConfidenceBadge level={c.confidence} prefix="fit" />
                  </div>
                  <dl className="mt-2 grid grid-cols-3 gap-2 pl-6 text-xs">
                    <div>
                      <dt className="text-muted-foreground">Marginal {out === "revenue" ? "ROAS" : "conv. / 1k"}</dt>
                      <dd className="tabular font-semibold">{out === "revenue" ? `${c.marginal.toFixed(2)}x` : (c.marginal * 1000).toFixed(2)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Elasticity b</dt>
                      <dd className="tabular font-semibold">
                        {c.b.toFixed(2)}{" "}
                        {c.b_ci[0] !== null && c.b_ci[1] !== null && (
                          <span className="text-muted-foreground font-normal">
                            ({c.b_ci[0].toFixed(2)}–{c.b_ci[1].toFixed(2)})
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Fit</dt>
                      <dd className="tabular font-semibold">
                        R² {c.r2.toFixed(2)} <span className="text-muted-foreground font-normal">· {c.n_days}d</span>
                      </dd>
                    </div>
                  </dl>
                </div>
                <div className="min-w-0 pl-6 md:pl-0">
                  <div className="text-muted-foreground mb-1.5 flex justify-between text-[11px]">
                    <span>
                      data <span className="tabular text-foreground font-medium">{s.dataPct}%</span>
                    </span>
                    <span>
                      prior <span className="tabular text-foreground font-medium">{s.priorPct}%</span>
                    </span>
                  </div>
                  <div className="bg-muted flex h-2 overflow-hidden rounded-full" aria-hidden>
                    <div style={{ width: `${s.dataPct}%`, background: color }} />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed">
                    Raw fit <span className="tabular font-semibold">{c.b_ols.toFixed(2)}</span> →{" "}
                    pooled <span className="tabular font-semibold">{c.b.toFixed(2)}</span>; we trust{" "}
                    <span className="tabular font-semibold">{s.dataPct}%</span> of the data and{" "}
                    <span className="tabular font-semibold">{s.priorPct}%</span> of the prior because this platform&apos;s data is{" "}
                    {s.noisy}.
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="bg-muted/40 mt-2 rounded-lg border p-3 text-xs leading-relaxed">
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <Info className="size-3.5" /> What is shrinkage?
          </div>
          <p className="text-muted-foreground">
            Elasticity b says how {out} scales with spend: b&nbsp;&lt;&nbsp;1 means diminishing returns. A single platform&apos;s
            daily data rarely pins b down, because spend moves with seasonality and promotions that also move conversion rates.
            So each raw fit is pulled toward a prior of b&nbsp;≈&nbsp;{PRIOR_B.toFixed(2)} (sd {PRIOR_SD.toFixed(2)}, typical for
            paid social and search), in proportion to how uncertain the fit is across 200 bootstrap resamples. Noisy platforms lean
            on the prior; clean ones keep their own estimate.
            {mae && (
              <>
                {" "}
                Measured against the synthetic ground-truth curves, pooling cut the mean elasticity error from{" "}
                <span className="text-foreground tabular font-medium">{mae.unpooled.toFixed(3)}</span> to{" "}
                <span className="text-foreground tabular font-medium">{mae.pooled.toFixed(3)}</span> (advisor eval).
              </>
            )}
          </p>
        </div>

        <Collapsible className="mt-3">
          <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group flex items-center gap-1 text-xs">
            <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" /> Engine output (raw reasons)
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="text-muted-foreground mt-2 space-y-1 font-mono text-[11px]">
              {advice.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}
