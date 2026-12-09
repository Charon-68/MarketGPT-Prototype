"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Bot } from "lucide-react";
import { useMemo, useState } from "react";

import { PlatformIcon } from "@/components/app/platform-icon";
import { SectionTitle } from "@/components/app/page-header";
import { ScopedLink } from "@/components/app/scoped-link";
import { DeltaPill } from "@/components/kpi/kpi-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useScoped } from "@/hooks/use-api";
import { formatMetric, PLATFORM_COLOR } from "@/lib/format";
import { rowsToObjects, type Tabular } from "@/lib/types";
import { cn } from "@/lib/utils";

type C = Record<string, number | null> & { campaign_id: string; campaign_name: string; platform: string };

export function CampaignTable({ hasRevenue }: { hasRevenue: boolean }) {
  const { data, isLoading } = useScoped<Tabular>("/api/campaigns", { limit: 60 });
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" }>({ key: "spend", dir: "desc" });
  const [showAll, setShowAll] = useState(false);
  const ccy = data?.currency ?? "USD";
  const rows = useMemo(() => {
    const r = data ? rowsToObjects<C>(data) : [];
    return [...r].sort((a, b) => {
      const av = a[sort.key] ?? -Infinity;
      const bv = b[sort.key] ?? -Infinity;
      return (av < bv ? -1 : av > bv ? 1 : 0) * (sort.dir === "asc" ? 1 : -1);
    });
  }, [data, sort]);
  const maxSpend = Math.max(1, ...rows.map((r) => r.spend ?? 0));
  const cols = hasRevenue
    ? [
        { key: "spend", label: "Spend", format: "currency" },
        { key: "revenue", label: "Revenue", format: "currency" },
        { key: "roas", label: "ROAS", format: "ratio", good: "up" },
        { key: "conversions", label: "Conv.", format: "number" },
        { key: "cpa", label: "CPA", format: "currency2", good: "down" },
      ]
    : [
        { key: "spend", label: "Spend", format: "currency" },
        { key: "conversions", label: "Leads", format: "number" },
        { key: "cpa", label: "CPA", format: "currency2", good: "down" },
        { key: "ctr", label: "CTR", format: "pct", good: "up" },
        { key: "cvr", label: "CVR", format: "pct", good: "up" },
      ];
  const effKey = hasRevenue ? "roas" : "cpa";
  const effVals = rows.map((r) => r[effKey]).filter((v): v is number => v != null).sort((a, b) => a - b);
  const median = effVals[Math.floor(effVals.length / 2)] ?? 0;
  const visible = showAll ? rows : rows.slice(0, 10);

  const header = (key: string, label: string) => (
    <button
      className="hover:text-foreground inline-flex items-center gap-1"
      onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))}
    >
      {label}
      {sort.key === key ? sort.dir === "desc" ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
    </button>
  );

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint={`${rows.length} campaigns · ${hasRevenue ? "ROAS" : "CPA"} tinted against the client median`}
          right={
            <Button variant="outline" size="sm" asChild>
              <ScopedLink href={`/workspace/copilot?q=${encodeURIComponent("Which campaigns should we pause or scale, and why?")}`}>
                <Bot /> Ask which to pause
              </ScopedLink>
            </Button>
          }
        >
          Campaign leaderboard
        </SectionTitle>
        {isLoading ? (
          <Skeleton className="h-80" />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[38%]">Campaign</TableHead>
                  {cols.map((c) => (
                    <TableHead key={c.key} className="text-right">
                      {header(c.key, c.label)}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">vs prev.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => {
                  const eff = r[effKey];
                  const effTone = eff == null || !median ? "" : (hasRevenue ? eff >= median * 1.15 : eff <= median * 0.85) ? "good" : (hasRevenue ? eff <= median * 0.8 : eff >= median * 1.2) ? "bad" : "";
                  const prev = r[`${effKey}__prev`];
                  return (
                    <TableRow key={`${r.platform}-${r.campaign_id}`}>
                      <TableCell className="max-w-0">
                        <div className="flex items-center gap-2">
                          <PlatformIcon platform={r.platform} />
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="truncate font-medium">{r.campaign_name}</span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-80">
                              {r.campaign_name} <span className="text-muted-foreground">· id {r.campaign_id}</span>
                            </TooltipContent>
                          </Tooltip>
                        </div>
                        <div className="bg-muted mt-1.5 ml-6 h-1 overflow-hidden rounded-full">
                          <div className="h-full rounded-full" style={{ width: `${((r.spend ?? 0) / maxSpend) * 100}%`, background: PLATFORM_COLOR[r.platform], opacity: 0.6 }} />
                        </div>
                      </TableCell>
                      {cols.map((c) => (
                        <TableCell
                          key={c.key}
                          className={cn(
                            "tabular text-right",
                            c.key === effKey && effTone === "good" && "font-semibold text-[var(--good-text)]",
                            c.key === effKey && effTone === "bad" && "font-semibold text-[var(--critical)]",
                          )}
                        >
                          {formatMetric(r[c.key], c.format, ccy, c.format === "currency")}
                        </TableCell>
                      ))}
                      <TableCell className="text-right">
                        <DeltaPill delta={eff != null && prev ? (eff - prev) / Math.abs(prev) : null} goodDirection={hasRevenue ? "up" : "down"} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {rows.length > 10 && (
              <div className="mt-2 flex justify-center">
                <Button variant="ghost" size="sm" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show top 10" : `Show all ${rows.length}`}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
