"use client";

import { PlatformIcon } from "@/components/app/platform-icon";
import { SectionTitle } from "@/components/app/page-header";
import { DeltaPill } from "@/components/kpi/kpi-card";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useScoped } from "@/hooks/use-api";
import { formatMetric, PLATFORM_COLOR, PLATFORM_LABEL } from "@/lib/format";
import { rowsToObjects, type Tabular } from "@/lib/types";

type P = Record<string, number | null> & { platform: string };

/** Share of spend vs share of results per platform: the agency's first reallocation question. */
/** `hasRevenue` is undefined until the overview says which goal applies (see CampaignTable). */
export function PlatformCompare({ hasRevenue }: { hasRevenue: boolean | undefined }) {
  const { data, isLoading } = useScoped<Tabular>("/api/platforms");
  const rows = data ? rowsToObjects<P>(data) : [];
  const ccy = data?.currency ?? "USD";
  const totalSpend = rows.reduce((s, r) => s + (r.spend ?? 0), 0);
  const outcome = hasRevenue ? "revenue" : "conversions";
  const totalOutcome = rows.reduce((s, r) => s + (r[outcome] ?? 0), 0);
  const eff = hasRevenue ? "roas" : "cpa";

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle hint={`Share of spend vs share of ${outcome}`}>Platforms</SectionTitle>
        {isLoading || hasRevenue === undefined ? (
          <Skeleton className="h-[230px]" /* three platform rows when the card is full width (below lg) */ />
        ) : (
          <div className="space-y-4">
            {rows.map((r) => {
              const spendShare = totalSpend ? (r.spend ?? 0) / totalSpend : 0;
              const outShare = totalOutcome ? (r[outcome] ?? 0) / totalOutcome : 0;
              return (
                <div key={r.platform}>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2 font-medium">
                      <PlatformIcon platform={r.platform} />
                      {PLATFORM_LABEL[r.platform]}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <span className="text-muted-foreground text-xs">{eff.toUpperCase()}</span>
                      <span className="tabular font-semibold">{formatMetric(r[eff], hasRevenue ? "ratio" : "currency2", ccy)}</span>
                      <DeltaPill
                        delta={r[eff] != null && r[`${eff}__prev`] ? ((r[eff] as number) - (r[`${eff}__prev`] as number)) / Math.abs(r[`${eff}__prev`] as number) : null}
                        goodDirection={hasRevenue ? "up" : "down"}
                      />
                    </span>
                  </div>
                  <Bar label="Spend" share={spendShare} value={formatMetric(r.spend, "currency", ccy, true)} color={PLATFORM_COLOR[r.platform]} muted />
                  <Bar label={hasRevenue ? "Revenue" : "Conv."} share={outShare} value={formatMetric(r[outcome], hasRevenue ? "currency" : "number", ccy, true)} color={PLATFORM_COLOR[r.platform]} />
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Bar({ label, share, value, color, muted }: { label: string; share: number; value: string; color: string; muted?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5 text-xs">
      <span className="text-muted-foreground w-12 shrink-0">{label}</span>
      <div className="bg-muted relative h-2 flex-1 overflow-hidden rounded-full">
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500"
          style={{ width: `${Math.max(share * 100, 1)}%`, background: color, opacity: muted ? 0.45 : 1 }}
        />
      </div>
      <span className="tabular w-10 shrink-0 text-right">{(share * 100).toFixed(0)}%</span>
      <span className="tabular text-muted-foreground w-14 shrink-0 text-right">{value}</span>
    </div>
  );
}
