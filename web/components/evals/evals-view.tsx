"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { motion } from "motion/react";
import { parseAsStringLiteral, useQueryState } from "nuqs";

import { PageHeader } from "@/components/app/page-header";
import { StatusBadge, type StatusTone } from "@/components/dq/status";
import { AdvisorEvalCard } from "@/components/evals/advisor-eval";
import { AiOps } from "@/components/evals/ai-ops";
import { AnomalyEvalCard } from "@/components/evals/anomaly-eval";
import { CopilotEvalCard } from "@/components/evals/copilot-eval";
import { PromptLibrary } from "@/components/evals/prompt-library";
import { pct, type EvalsResponse, type PromptsResponse, type Telemetry } from "@/components/evals/types";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";

const TABS = ["evals", "prompts", "ops"] as const;

export function EvalsView() {
  const [tab, setTab] = useQueryState("tab", parseAsStringLiteral(TABS).withDefault("evals").withOptions({ history: "replace" }));
  const evals = useQuery({ queryKey: ["evals"], queryFn: () => apiGet<EvalsResponse>("/api/evals") });
  const prompts = useQuery({ queryKey: ["prompts"], queryFn: () => apiGet<PromptsResponse>("/api/prompts"), enabled: tab === "prompts" });
  const tele = useQuery({ queryKey: ["telemetry"], queryFn: () => apiGet<Telemetry>("/api/ai/telemetry"), enabled: tab === "ops", refetchInterval: tab === "ops" ? 15_000 : false });
  const d = evals.data;
  const stamp = d?.anomaly?.timestamp ?? d?.advisor?.timestamp;

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        eyebrow="Trust · measured, not claimed"
        title="Evals"
        description={
          <>
            Every AI feature is scored against ground truth from the data generator, and the score is shown here, including the misses.
            {stamp && <span className="text-muted-foreground/85"> Last run {new Date(stamp).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</span>}
          </>
        }
      />

      {evals.error && (
        <Card className="mb-6 flex-row items-center gap-3 border-[var(--critical)]/40 p-4 text-sm">
          <AlertCircle className="size-4 text-[var(--critical)]" />
          Could not load eval results: {(evals.error as Error).message}
        </Card>
      )}

      <Hero data={d} />

      <Tabs value={tab} onValueChange={(v) => setTab(v as (typeof TABS)[number])} className="mt-6">
        <TabsList>
          <TabsTrigger value="evals" className="px-3">Eval results</TabsTrigger>
          <TabsTrigger value="prompts" className="px-3">Prompt library</TabsTrigger>
          <TabsTrigger value="ops" className="px-3">AI ops</TabsTrigger>
        </TabsList>
        <TabsContent value="evals" className="mt-3">
          {evals.isLoading || !d ? (
            <Skeleton className="h-[600px] rounded-xl" />
          ) : (
            <div className="space-y-4">
              <div className="space-y-4">
                {d.anomaly ? <AnomalyEvalCard data={d.anomaly} /> : <Missing what="Anomaly eval" cmd="uv run python -m evals.anomaly_eval" />}
                {d.advisor ? <AdvisorEvalCard data={d.advisor} /> : <Missing what="Advisor eval" cmd="uv run python -m evals.advisor_eval" />}
              </div>
              <CopilotEvalCard data={d} />
            </div>
          )}
        </TabsContent>
        <TabsContent value="prompts" className="mt-3">
          <PromptLibrary data={prompts.data} isLoading={prompts.isLoading} />
        </TabsContent>
        <TabsContent value="ops" className="mt-3">
          <AiOps data={tele.data} isLoading={tele.isLoading} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Missing({ what, cmd }: { what: string; cmd: string }) {
  return (
    <Card className="items-center justify-center border-dashed px-6 py-12 text-center">
      <div className="text-sm font-medium">{what} has not been run yet</div>
      <code className="bg-muted rounded-md border px-2 py-1 font-mono text-[11px]">cd api &amp;&amp; {cmd}</code>
    </Card>
  );
}

type HeroItem = { k: string; v: string; sub: string; tone: StatusTone; badge: string; bar?: number };

function Hero({ data }: { data?: EvalsResponse }) {
  if (!data)
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[148px] rounded-xl" />
        ))}
      </div>
    );
  const a = data.anomaly;
  const ad = data.advisor;
  const c = data.copilot;
  const items: HeroItem[] = [];
  if (a) {
    const hits = a.per_anomaly.filter((x) => x.detected).length;
    items.push(
      { k: "Anomaly F1", v: pct(a.f1), sub: `precision ${pct(a.precision)} · recall ${pct(a.recall)}`, tone: a.f1 >= 0.8 ? "pass" : "warn", badge: a.f1 >= 0.8 ? "Strong" : "Fair", bar: a.f1 },
      { k: "Labelled anomalies caught", v: `${hits}/${a.per_anomaly.length}`, sub: `${a.alerts} alerts raised, ${a.unmatched_alerts.length} unmatched`, tone: hits === a.per_anomaly.length ? "pass" : "miss", badge: hits === a.per_anomaly.length ? "None missed" : `${a.per_anomaly.length - hits} missed`, bar: hits / Math.max(1, a.per_anomaly.length) },
    );
  }
  if (ad) {
    const cut = ad.elasticity_mae_unpooled ? 1 - ad.elasticity_mae / ad.elasticity_mae_unpooled : null;
    items.push(
      { k: "Elasticity error (MAE)", v: ad.elasticity_mae.toFixed(3), sub: `vs ${ad.elasticity_mae_unpooled.toFixed(3)} unpooled${cut != null ? ` (${Math.round(cut * 100)}% lower)` : ""}`, tone: "pass", badge: "Pooling helps" },
      { k: "CI coverage", v: pct(ad.ci_coverage, 0), sub: "true b inside the 90% interval", tone: ad.ci_coverage >= 0.85 ? "pass" : "warn", badge: ad.ci_coverage >= 0.85 ? "Calibrated" : "Over-confident", bar: ad.ci_coverage },
      { k: "Harmful recommendations", v: String(ad.harmful_recommendations), sub: `across ${ad.clients.length} clients on the true curves`, tone: ad.harmful_recommendations ? "error" : "pass", badge: ad.harmful_recommendations ? "Review" : "None" },
    );
  }
  items.push(
    c
      ? { k: "Copilot golden set", v: pct(c.score), sub: `${c.passed}/${c.n} cases · ${pct(c.verified_rate)} verified`, tone: c.score >= 0.9 ? "pass" : c.score >= 0.75 ? "warn" : "error", badge: `prompt ${c.prompt_version}`, bar: c.score }
      : { k: "Copilot golden set", v: "–", sub: "runs once the API key is configured", tone: "info", badge: "Not run yet" },
  );

  return (
    <div className="bg-border relative overflow-hidden rounded-2xl border">
      <div className="relative grid grid-cols-2 gap-px md:grid-cols-3 xl:grid-cols-6">
        {items.map((it, i) => (
          <motion.div
            key={it.k}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05, duration: 0.35 }}
            className="bg-card relative flex flex-col overflow-hidden px-4 py-4 sm:px-5 sm:py-5"
          >
            <div className="text-muted-foreground relative text-xs font-medium">{it.k}</div>
            <div className={cn("tabular relative mt-2 text-3xl font-semibold tracking-tight sm:text-4xl", it.v === "–" && "text-muted-foreground")}>{it.v}</div>
            <div className="text-muted-foreground mt-1 text-[11px] leading-snug">{it.sub}</div>
            {it.bar !== undefined ? (
              <div className="bg-muted mt-3 h-1 overflow-hidden rounded-full">
                <motion.div
                  className="h-full rounded-full bg-[var(--brand)]"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(1, it.bar) * 100}%` }}
                  transition={{ delay: 0.2 + i * 0.05, duration: 0.7, ease: [0.2, 0, 0, 1] }}
                />
              </div>
            ) : (
              <div className="mt-3 h-1" />
            )}
            <div className="mt-3">
              <StatusBadge tone={it.tone} label={it.badge} />
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
