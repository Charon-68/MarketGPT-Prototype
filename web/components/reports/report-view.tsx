"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Link2, ListChecks, Printer, RefreshCw, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/page-header";
import { PlatformIcon } from "@/components/app/platform-icon";
import { SqlSheet } from "@/components/app/sql-sheet";
import { DeltaPill } from "@/components/kpi/kpi-card";
import { FactMarkdown, SectionCheck } from "@/components/reports/fact-markdown";
import { copyPortalLink } from "@/components/reports/portal-link";
import { ModeBadge, VerificationBadge } from "@/components/reports/report-meta";
import { delta, kpisFor, type Report, type ReportSection } from "@/components/reports/types";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/app/error-state";
import { MorphButton } from "@/components/app/morph-button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CopilotAdditions } from "@/components/reports/copilot-additions";
import { useScope } from "@/hooks/use-scope";
import { apiGet, qs } from "@/lib/api";
import { formatMetric, formatRange, PLATFORM_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ReportView() {
  const { client } = useScope();
  const qc = useQueryClient();
  const key = ["report", client];
  const { data, isLoading, error, refetch } = useQuery({ queryKey: key, queryFn: () => apiGet<Report>(`/api/report${qs({ client })}`) });
  const [regenerating, setRegenerating] = useState(false);

  const regenerate = async () => {
    let ok = false;
    setRegenerating(true);
    try {
      const r = await apiGet<Report>(`/api/report${qs({ client, refresh: 1 })}`);
      qc.setQueryData(key, r);
      ok = true;
      toast.success("Report regenerated", {
        description: r.mode === "ai" ? "Fresh AI draft, re-verified." : "Rebuilt from the latest warehouse facts (template mode).",
      });
    } catch (e) {
      toast.error("Could not regenerate", { description: (e as Error).message });
    } finally {
      setRegenerating(false);
    }
    return ok;
  };

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader
        eyebrow={data ? `${data.client.name} · weekly report` : "Weekly report"}
        title="Weekly client report"
        // Two lines below lg (the comparison gets its own line), reserved before the data arrives.
        descriptionClassName="min-h-10 lg:min-h-5"
        description={
          data ? (
            <>
              Week of {formatRange(data.range)}
              {data.compare_range && (
                <span className="text-muted-foreground/85 block lg:inline">
                  <span className="hidden lg:inline"> · </span>compared with {formatRange(data.compare_range)}
                </span>
              )}
            </>
          ) : (
            " "
          )
        }
        actions={
          <>
            <SqlSheet sql={data ? Object.values(data.sql) : undefined} reserve />
            <MorphButton
              icon={<RefreshCw />}
              label="Regenerate report"
              busyLabel="Regenerating…"
              doneLabel="Report regenerated"
              run={regenerate}
              disabled={!data}
            />
            <MorphButton
              icon={<Link2 />}
              label="Copy client portal link"
              busyLabel="Copying…"
              doneLabel="Link copied"
              run={() => copyPortalLink(client, data?.client.name)}
            />
            <Button size="sm" asChild>
              <a href={`/report/${client}/print`} target="_blank" rel="noreferrer">
                <Printer /> Print / PDF
              </a>
            </Button>
          </>
        }
      />

      {error && <ErrorState what="The weekly report" error={error} onRetry={refetch} />}

      {!data && error ? null : isLoading || !data ? (
        <div className="space-y-4">
          <Skeleton className="h-40 rounded-xl" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : (
        <ReportBody report={data} regenerating={regenerating} />
      )}
    </div>
  );
}

function ReportBody({ report, regenerating }: { report: Report; regenerating: boolean }) {
  const ccy = report.currency;
  const { hasRevenue, defs } = kpisFor(report);
  return (
    // aria-busy, not opacity: an ancestor's opacity would blind the glass tiles inside.
    <div className="space-y-4" aria-busy={regenerating || undefined}>
      {/* Headline */}
      <Card className="relative gap-0 overflow-hidden p-0">
        <div className="brand-glow pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <VerificationBadge v={report.verification} />
            <ModeBadge report={report} />
            <span className="text-muted-foreground text-xs">Hover or tap any number to see the SQL behind it.</span>
          </div>
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
            <FactMarkdown
              markdown={report.headline.markdown}
              facts={report.facts}
              currency={ccy}
              marker="draw"
              className="text-xl leading-relaxed font-semibold tracking-tight text-balance sm:text-2xl sm:leading-relaxed"
            />
          </motion.div>
        </div>
      </Card>

      <CopilotAdditions client={report.client.client_id} />

      {/* KPI tiles */}
      <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-3", defs.length >= 6 ? "lg:grid-cols-6" : "lg:grid-cols-5")}>
        {defs.map((d, i) => (
          <motion.div
            key={d.key}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.04 * i, duration: 0.3 }}
            className={cn(i === defs.length - 1 && defs.length % 2 === 1 && "col-span-2 md:col-span-1")}
          >
            <Card className="gap-1 px-4 py-3.5">
              <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs font-medium">
                {d.label}
                <DeltaPill delta={delta(report.kpis[d.key], report.kpis[`${d.key}__prev`])} goodDirection={d.good} />
              </div>
              <div className="tabular text-xl font-semibold tracking-tight">
                {formatMetric(report.kpis[d.key], d.format, ccy, d.format === "currency")}
              </div>
              <div className="text-muted-foreground text-[11px]">
                vs {formatMetric(report.kpis[`${d.key}__prev`], d.format, ccy, d.format === "currency")} prior week
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Sections */}
      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title="Highlights" icon={<Sparkles className="size-4 text-[var(--good-text)]" />} items={report.highlights} report={report} />
        <SectionCard title="Concerns" icon={<CircleAlert className="size-4 text-[var(--serious)]" />} items={report.concerns} report={report} />
        <SectionCard title="Next steps" icon={<ListChecks className="size-4 text-[var(--brand)]" />} items={report.next_steps} report={report} numbered />
      </div>

      {/* Platform table */}
      <Card className="gap-0 py-0">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">By platform</h2>
            <p className="text-muted-foreground text-xs">This week, with change vs the prior week</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Platform</TableHead>
                <TableHead className="text-right">Spend</TableHead>
                {hasRevenue && <TableHead className="text-right">Revenue</TableHead>}
                {hasRevenue && <TableHead className="text-right">ROAS</TableHead>}
                <TableHead className="text-right">Conversions</TableHead>
                <TableHead className="pr-4 text-right">CPA</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.platforms.map((p) => (
                <TableRow key={p.platform}>
                  <TableCell className="pl-4 font-medium">
                    <span className="flex items-center gap-2">
                      <PlatformIcon platform={p.platform} />
                      {PLATFORM_LABEL[p.platform] ?? p.platform}
                    </span>
                  </TableCell>
                  <Cell v={p.spend} prev={p.spend__prev} format="currency" ccy={ccy} good="neutral" />
                  {hasRevenue && <Cell v={p.revenue} prev={p.revenue__prev} format="currency" ccy={ccy} good="up" />}
                  {hasRevenue && <Cell v={p.roas} prev={p.roas__prev} format="ratio" ccy={ccy} good="up" />}
                  <Cell v={p.conversions} prev={p.conversions__prev} format="number" ccy={ccy} good="up" />
                  <Cell v={p.cpa} prev={p.cpa__prev} format="currency2" ccy={ccy} good="down" className="pr-4" />
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      {report.usage && (
        <p className="text-muted-foreground text-right text-[11px]">
          Generated in {((report.usage.latency_ms ?? 0) / 1000).toFixed(1)}s · {report.usage.output_tokens} output tokens · $
          {(report.usage.cost_usd ?? 0).toFixed(4)}
        </p>
      )}
    </div>
  );
}

function Cell({
  v,
  prev,
  format,
  ccy,
  good,
  className,
}: {
  v: number | null;
  prev: number | null;
  format: string;
  ccy: string;
  good: "up" | "down" | "neutral";
  className?: string;
}) {
  return (
    <TableCell className={cn("text-right", className)}>
      <div className="flex items-center justify-end gap-2">
        <span className="tabular font-medium">{formatMetric(v, format, ccy)}</span>
        <DeltaPill delta={delta(v, prev)} goodDirection={good} className="hidden sm:inline-flex" />
      </div>
    </TableCell>
  );
}

function SectionCard({
  title,
  icon,
  items,
  report,
  numbered,
}: {
  title: string;
  icon: React.ReactNode;
  items: ReportSection[];
  report: Report;
  numbered?: boolean;
}) {
  return (
    <Card className="gap-0 py-4">
      <div className="flex items-center gap-2 px-4 pb-3">
        {icon}
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-muted-foreground ml-auto text-xs">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground px-4 text-sm">Nothing to report this week.</p>
      ) : (
        <ol className="space-y-3 px-4">
          {items.map((s, i) => (
            <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
              <span className="mt-0.5 shrink-0">
                {numbered ? (
                  <span className="bg-muted text-muted-foreground inline-flex size-5 items-center justify-center rounded-full text-[11px] font-semibold">
                    {i + 1}
                  </span>
                ) : (
                  <SectionCheck v={s.verification} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <FactMarkdown markdown={s.markdown} facts={report.facts} currency={report.currency} />
              </div>
              {numbered && (
                <span className="mt-1 shrink-0">
                  <SectionCheck v={s.verification} />
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
