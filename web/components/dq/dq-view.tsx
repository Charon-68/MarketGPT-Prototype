"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Bot, CheckCircle2, Info, TriangleAlert, XCircle } from "lucide-react";
import { motion } from "motion/react";

import { PageHeader } from "@/components/app/page-header";
import { ScopedLink } from "@/components/app/scoped-link";
import { ChecksTable } from "@/components/dq/checks-table";
import { LineagePanel } from "@/components/dq/lineage-panel";
import { ReconciliationChart } from "@/components/dq/reconciliation-chart";
import { StatusBadge, statusText, type StatusTone } from "@/components/dq/status";
import { healthScore, type DqResponse, type Lineage, type Reconciliation } from "@/components/dq/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentClient } from "@/hooks/use-api";
import { useScope } from "@/hooks/use-scope";
import { apiGet, qs } from "@/lib/api";
import { cn } from "@/lib/utils";

export function DataQualityView() {
  const { client } = useScope();
  const c = useCurrentClient();
  const dq = useQuery({ queryKey: ["dq", client], queryFn: () => apiGet<DqResponse>(`/api/dq${qs({ client })}`) });
  const recon = useQuery({ queryKey: ["recon", client], queryFn: () => apiGet<Reconciliation>(`/api/reconciliation${qs({ client })}`) });
  const lineage = useQuery({ queryKey: ["lineage"], queryFn: () => apiGet<Lineage>("/api/lineage"), staleTime: 5 * 60_000 });

  const checkedAt = dq.data?.checked_at ? new Date(dq.data.checked_at) : null;

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        eyebrow={c ? `${c.name} · data quality` : "Data quality"}
        title="Data quality"
        description={
          <>
            Automated checks on every ingest, reconciliation against first-party orders, and row-level lineage.
            {checkedAt && (
              <span className="text-muted-foreground/85">
                {" "}
                Last run {checkedAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                {dq.data?.run_id && <span className="font-mono"> · {dq.data.run_id}</span>}
              </span>
            )}
          </>
        }
        actions={
          <Button size="sm" variant="outline" asChild>
            <ScopedLink href={`/workspace/copilot?q=${encodeURIComponent("Are there any data-quality problems I should know about before trusting this week's numbers?")}`}>
              <Bot /> Ask about data issues
            </ScopedLink>
          </Button>
        }
      />

      {(dq.error || recon.error) && (
        <Card className="mb-6 flex-row items-center gap-3 border-[var(--critical)]/40 p-4 text-sm">
          <AlertCircle className="size-4 text-[var(--critical)]" />
          Could not load data-quality results: {((dq.error || recon.error) as Error).message}
        </Card>
      )}

      <SummaryStrip data={dq.data} />

      <div className="mt-4">
        <ReconciliationChart data={recon.data} isLoading={recon.isLoading} platforms={c?.platforms ?? []} />
      </div>

      <div className="mt-4">{dq.isLoading || !dq.data ? <Skeleton className="h-96 rounded-xl" /> : <ChecksTable checks={dq.data.checks} />}</div>

      <div className="mt-4">
        <LineagePanel data={lineage.data} isLoading={lineage.isLoading} client={client} />
      </div>
    </div>
  );
}

function SummaryStrip({ data }: { data?: DqResponse }) {
  if (!data)
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-[1.35fr_repeat(4,1fr)]">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className={cn("h-[104px] rounded-xl", i === 0 && "col-span-2 sm:col-span-4 xl:col-span-1")} />
        ))}
      </div>
    );
  const s = data.summary;
  const score = healthScore(data.checks);
  const tone: StatusTone = score == null ? "info" : s.errors > 0 || score < 70 ? "error" : s.warnings > 0 || score < 90 ? "warn" : "pass";
  const verdict = tone === "pass" ? "Healthy" : tone === "warn" ? "Usable, with caveats" : "Needs attention";
  const tiles: { label: string; value: number; tone: StatusTone; icon: typeof CheckCircle2; hint: string }[] = [
    { label: "Passing", value: s.passing, tone: "pass", icon: CheckCircle2, hint: `of ${s.checks} check runs` },
    { label: "Failing (errors)", value: s.errors, tone: s.errors ? "error" : "pass", icon: XCircle, hint: s.errors ? "error-severity checks flagged" : "nothing blocking" },
    { label: "Warnings", value: s.warnings, tone: s.warnings ? "warn" : "pass", icon: TriangleAlert, hint: "handled, worth knowing" },
    { label: "Info", value: s.info, tone: "info", icon: Info, hint: "observations, not defects" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-[1.35fr_repeat(4,1fr)]">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="col-span-2 sm:col-span-4 xl:col-span-1">
        <Card className="h-full flex-row items-center gap-4 px-4 py-4">
          <ScoreRing score={score ?? 0} tone={tone} />
          <div className="min-w-0">
            <div className="text-muted-foreground text-xs font-medium">Health score</div>
            <div className="mt-1">
              <StatusBadge tone={tone} label={verdict} />
            </div>
            <div className="text-muted-foreground mt-1.5 text-[11px] leading-snug">Severity-weighted pass rate</div>
          </div>
        </Card>
      </motion.div>
      {tiles.map((t, i) => (
        <motion.div key={t.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: (i + 1) * 0.04, duration: 0.3 }}>
          <Card className="h-full gap-0 px-4 py-4">
            <div className="text-muted-foreground flex items-center justify-between text-xs font-medium">
              {t.label}
              <t.icon className={cn("size-3.5", statusText(t.tone))} aria-hidden />
            </div>
            <div className="tabular mt-2 text-2xl font-semibold tracking-tight">{t.value}</div>
            <div className="text-muted-foreground mt-0.5 text-[11px]">{t.hint}</div>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}

function ScoreRing({ score, tone }: { score: number; tone: StatusTone }) {
  const r = 26;
  const circ = 2 * Math.PI * r;
  const color = tone === "pass" ? "var(--good)" : tone === "warn" ? "var(--warning)" : tone === "error" ? "var(--critical)" : "var(--muted-foreground)";
  return (
    <div className="relative size-16 shrink-0">
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--muted)" strokeWidth="5" />
        <motion.circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: circ * (1 - score / 100) }}
          transition={{ duration: 0.8, ease: [0.2, 0, 0, 1] }}
        />
      </svg>
      <div className="tabular absolute inset-0 flex items-center justify-center text-lg font-semibold">{score}</div>
    </div>
  );
}
