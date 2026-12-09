"use client";

import { SectionTitle } from "@/components/app/page-header";
import { PlatformDot } from "@/components/app/platform-icon";
import { StatusBadge } from "@/components/dq/status";
import { CLIENT_NAME, pct, type AdvisorEval, type AdvisorFit } from "@/components/evals/types";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";

const PORDER = ["meta", "google", "tiktok"];

export function AdvisorEvalCard({ data }: { data: AdvisorEval }) {
  const fits = [...data.fits].sort((a, b) => a.client_id.localeCompare(b.client_id) || PORDER.indexOf(a.platform) - PORDER.indexOf(b.platform));
  const vals = fits.flatMap((f) => [f.ci[0], f.ci[1], f.b_true, f.b_ols]);
  const lo = Math.floor(Math.min(...vals) * 10) / 10;
  const hi = Math.ceil(Math.max(...vals) * 10) / 10;
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-9; t += 0.1) ticks.push(Math.round(t * 10) / 10);
  const inCi = fits.filter((f) => f.in_ci).length;

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint="Recovered diminishing-returns exponent b (conversions ∝ spend^b) vs the generator's true b, per client × platform"
          right={<StatusBadge className="hidden sm:inline-flex" tone={inCi === fits.length ? "pass" : "warn"} label={`${inCi}/${fits.length} true b inside CI`} />}
        >
          Budget advisor: elasticity recovery
        </SectionTitle>

        <div className="text-muted-foreground mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <span className="flex items-center gap-1.5">
            <span className="bg-muted-foreground size-2 rounded-full" /> Fitted b (pooled), coloured by platform
          </span>
          <span className="flex items-center gap-1.5">
            <span className="bg-muted-foreground h-px w-4" /> 90% bootstrap CI
          </span>
          <span className="flex items-center gap-1.5">
            <span className="bg-foreground h-3 w-0.5 rounded" /> True b
          </span>
          <span className="flex items-center gap-1.5">
            <span className="border-muted-foreground size-2 rounded-full border" /> Unpooled OLS
          </span>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[300px]">
            {fits.map((f) => (
              <FitRow key={`${f.client_id}-${f.platform}`} f={f} x={x} />
            ))}
            <div className="grid grid-cols-[92px_minmax(0,1fr)_24px] sm:grid-cols-[150px_minmax(0,1fr)_92px] gap-3">
              <span />
              <div className="relative mt-1 h-4">
                {ticks.map((t) => (
                  <span key={t} className="tabular text-muted-foreground absolute -translate-x-1/2 text-[10px]" style={{ left: x(t) }}>
                    {t.toFixed(1)}
                  </span>
                ))}
              </div>
              <span />
            </div>
          </div>
        </div>

        <div className="mt-6">
          <SectionTitle hint="Gain the advisor's recommended moves achieve on the true curves, as a share of the best possible (oracle) reallocation">
            Per-client share of the oracle gain
          </SectionTitle>
          <div className="space-y-2.5">
            {data.clients.map((c) => {
              const share = c.share_of_oracle ?? 0;
              return (
                <div key={c.client_id} className="grid grid-cols-[minmax(0,110px)_minmax(0,1fr)_56px] items-center gap-3 sm:grid-cols-[130px_minmax(0,1fr)_56px_190px]">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{CLIENT_NAME[c.client_id] ?? c.client_id}</div>
                    <div className="text-muted-foreground text-[11px]">
                      {c.objective} · {c.moves} move{c.moves === 1 ? "" : "s"}
                    </div>
                  </div>
                  <div className="bg-muted relative h-2 rounded-full">
                    <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--brand)]" style={{ width: `${Math.min(share, 1.1) / 1.1 * 100}%` }} />
                    <div className="bg-foreground/60 absolute -top-1 -bottom-1 w-px" style={{ left: `${(1 / 1.1) * 100}%` }} title="Oracle (100%)" />
                  </div>
                  <span className="tabular text-right text-sm font-semibold">{c.share_of_oracle == null ? "–" : pct(c.share_of_oracle, 0)}</span>
                  <div className="col-span-3 flex flex-wrap items-center gap-1.5 sm:col-span-1 sm:justify-end">
                    <span className="tabular text-muted-foreground text-[11px]">
                      +{c.true_gain_pct?.toFixed(2)}% vs +{c.oracle_gain_pct?.toFixed(2)}% oracle
                    </span>
                    <StatusBadge tone={c.harmful ? "error" : "pass"} label={c.harmful ? "Harmful" : "Not harmful"} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-muted-foreground mt-3 text-[11px] leading-relaxed">
            Above 100% is possible: the oracle runs the product&apos;s own greedy rules (5% steps, ±30% per platform, budget-neutral) on the true curves, so it is a benchmark, not a strict optimum.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function FitRow({ f, x }: { f: AdvisorFit; x: (v: number) => string }) {
  const color = PLATFORM_COLOR[f.platform];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="hover:bg-muted/40 grid grid-cols-[92px_minmax(0,1fr)_24px] sm:grid-cols-[150px_minmax(0,1fr)_92px] items-center gap-3 rounded-md py-1.5">
          <div className="flex min-w-0 items-center gap-1.5 pl-1 text-xs">
            <PlatformDot platform={f.platform} />
            <span className="flex min-w-0 flex-col leading-tight sm:block sm:truncate">
              <span className="truncate">{CLIENT_NAME[f.client_id] ?? f.client_id}</span>{" "}
              <span className="text-muted-foreground truncate text-[10px] sm:text-xs">
                <span className="hidden sm:inline">· </span>
                {PLATFORM_LABEL[f.platform] === "Google Ads" ? "Google" : PLATFORM_LABEL[f.platform]}
              </span>
            </span>
          </div>
          <div className="relative h-5">
            <div className="bg-border absolute inset-x-0 top-1/2 h-px" />
            {/* CI whisker */}
            <div className="absolute top-1/2 h-px -translate-y-1/2" style={{ left: x(f.ci[0]), width: `calc(${x(f.ci[1])} - ${x(f.ci[0])})`, background: color, height: 2 }} />
            <div className="absolute top-1/2 h-2.5 w-px -translate-y-1/2" style={{ left: x(f.ci[0]), background: color }} />
            <div className="absolute top-1/2 h-2.5 w-px -translate-y-1/2" style={{ left: x(f.ci[1]), background: color }} />
            {/* unpooled OLS */}
            <div className="border-muted-foreground absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border" style={{ left: x(f.b_ols) }} />
            {/* true b */}
            <div className="bg-foreground absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded" style={{ left: x(f.b_true) }} />
            {/* fitted b */}
            <div className="ring-card absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2" style={{ left: x(f.b_fit), background: color }} />
          </div>
          <div className="flex items-center justify-end gap-1.5 pr-1">
            <span className="tabular text-muted-foreground hidden text-[11px] sm:inline">±{f.abs_err.toFixed(3)}</span>
            <StatusBadge tone={f.in_ci ? "pass" : "warn"} label={f.in_ci ? "In CI" : "Out"} compact />
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        <div className="font-medium">
          {CLIENT_NAME[f.client_id] ?? f.client_id} · {PLATFORM_LABEL[f.platform]}
        </div>
        <div className="tabular mt-1 grid grid-cols-[auto_auto] gap-x-3">
          <span>True b</span>
          <span className="text-right">{f.b_true.toFixed(3)}</span>
          <span>Fitted (pooled)</span>
          <span className="text-right">{f.b_fit.toFixed(3)}</span>
          <span>90% CI</span>
          <span className="text-right">
            {f.ci[0].toFixed(3)} – {f.ci[1].toFixed(3)}
          </span>
          <span>Unpooled OLS</span>
          <span className="text-right">{f.b_ols.toFixed(3)}</span>
          <span>Abs. error</span>
          <span className="text-right">{f.abs_err.toFixed(3)}</span>
          <span>Confidence</span>
          <span className="text-right">{f.confidence}</span>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
