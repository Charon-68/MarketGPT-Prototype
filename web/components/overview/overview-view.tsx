"use client";

import { Bot, FileText } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { ScopedLink } from "@/components/app/scoped-link";
import { SqlSheet } from "@/components/app/sql-sheet";
import { KpiCard } from "@/components/kpi/kpi-card";
import { CampaignTable } from "@/components/overview/campaign-table";
import { PacingCard } from "@/components/overview/pacing-card";
import { PlatformCompare } from "@/components/overview/platform-compare";
import { TrendChart } from "@/components/overview/trend-chart";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/app/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentClient, useScoped } from "@/hooks/use-api";
import { PRESET_LABEL, useScope } from "@/hooks/use-scope";
import { formatRange } from "@/lib/format";
import type { Overview } from "@/lib/types";

const REVENUE_KPIS = ["spend", "revenue", "roas", "conversions", "cpa", "ctr"];
const LEAD_KPIS = ["spend", "conversions", "cpa", "cvr", "ctr", "cpc"];

export function OverviewView() {
  const { preset } = useScope();
  const client = useCurrentClient();
  const { data, isLoading, error, refetch } = useScoped<Overview>("/api/overview", {}, true, { keepPrevious: true });
  const hasRevenue = (client?.goal ?? "").toLowerCase().includes("roas") || (data?.kpis.find((k) => k.metric === "revenue")?.value ?? 0) > 0;
  const keys = hasRevenue ? REVENUE_KPIS : LEAD_KPIS;
  const kpis = keys.map((k) => data?.kpis.find((x) => x.metric === k)).filter(Boolean);

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        eyebrow={client ? `${client.name} · ${client.goal}` : "Overview"}
        title="Performance overview"
        description={
          data ? (
            <>
              {PRESET_LABEL[preset]} · {formatRange(data.range)}
              {data.compare_range && <span className="text-muted-foreground/85 hidden lg:inline"> · compared with {formatRange(data.compare_range)}</span>}
            </>
          ) : (
            " "
          )
        }
        actions={
          <>
            <SqlSheet sql={data?.sql} reserve />
            <Button variant="outline" size="sm" asChild>
              <ScopedLink href="/workspace/reports">
                <FileText /> Weekly report
              </ScopedLink>
            </Button>
            <Button size="sm" asChild>
              <ScopedLink href="/workspace/copilot">
                <Bot /> Ask the copilot
              </ScopedLink>
            </Button>
          </>
        }
      />

      {error && <ErrorState what="The overview" error={error} onRetry={refetch} />}

      {/* With no data at all, the error card stands alone: no skeletons pulsing forever under it. */}
      {!(error && !data) && (
      <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {isLoading || !data
          ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[145px] rounded-xl" />)
          : kpis.map((k, i) => <KpiCard key={k!.metric} kpi={k!} currency={data.currency} index={i} />)}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <TrendChart hasRevenue={data ? hasRevenue : undefined} />
        </div>
        <PlatformCompare hasRevenue={data ? hasRevenue : undefined} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <CampaignTable hasRevenue={data ? hasRevenue : undefined} />
        </div>
        <PacingCard />
      </div>
      </>
      )}
    </div>
  );
}
