"use client";

import { useQuery } from "@tanstack/react-query";
import { BellOff, Bot, DatabaseZap, Eye, Info } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { parseAsBoolean, parseAsStringLiteral, useQueryStates } from "nuqs";

import { PageHeader } from "@/components/app/page-header";
import { ErrorState } from "@/components/app/error-state";
import { ScopedLink } from "@/components/app/scoped-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrentClient } from "@/hooks/use-api";
import { useScope } from "@/hooks/use-scope";
import { apiGet, qs } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import { AlertCard } from "./alert-card";
import { SEVERITY } from "./severity";
import type { AnomaliesResponse, Severity } from "./types";

const SEVERITIES = ["critical", "high", "medium", "info"] as const;

export function AlertsView() {
  const { client } = useScope();
  const info = useCurrentClient();
  const [{ scope, expected, severity }, setFilters] = useQueryStates(
    {
      scope: parseAsStringLiteral(["client", "all"] as const).withDefault("client"),
      expected: parseAsBoolean.withDefault(false),
      severity: parseAsStringLiteral(SEVERITIES),
    },
    { history: "replace" },
  );
  const all = scope === "all";
  const path = `/api/anomalies${qs({ client: all ? undefined : client, include_expected: expected || undefined })}`;
  const { data, isLoading, error, refetch } = useQuery({ queryKey: [path], queryFn: () => apiGet<AnomaliesResponse>(path) });

  const alerts = data?.alerts ?? [];
  const shown = severity ? alerts.filter((a) => a.severity === severity) : alerts;
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, alerts.filter((a) => a.severity === s).length])) as Record<Severity, number>;
  const currencies = new Set(alerts.map((a) => a.currency));
  const atRisk = alerts.filter((a) => a.tone === "bad" && !a.expected);
  const stake = atRisk.reduce((s, a) => s + (a.money_at_stake ?? 0), 0);
  const issues = alerts.filter((a) => a.data_issue).length;
  const tiles = SEVERITIES.filter((s) => s !== "info" || expected);

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader
        eyebrow={all ? "All clients" : (info?.name ?? client)}
        title="Alerts"
        description="Unusual moves in spend, CTR, CPA, conversions, CPM and ROAS, each with the arithmetic that explains it."
        actions={
          <>
            <Tabs value={scope} onValueChange={(v) => void setFilters({ scope: v as "client" | "all" })}>
              <TabsList className="h-8">
                <TabsTrigger value="client" className="px-2.5 text-xs">
                  {info?.name ?? "This client"}
                </TabsTrigger>
                <TabsTrigger value="all" className="px-2.5 text-xs">
                  All clients
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <label className="bg-card/50 hover:bg-muted/40 inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-xs select-none">
              <Switch size="sm" checked={expected} onCheckedChange={(v) => void setFilters({ expected: v, severity: !v && severity === "info" ? null : severity })} />
              Show expected (promotions)
            </label>
            <MethodPopover method={data?.method} />
          </>
        }
      />

      {error && <ErrorState what="Alerts" error={error} onRetry={refetch} />}

      <div className={cn("grid gap-3", tiles.length === 4 ? "grid-cols-2 lg:grid-cols-5" : "grid-cols-2 lg:grid-cols-4")}>
        {tiles.map((s) => {
          const meta = SEVERITY[s];
          const Icon = meta.icon;
          const active = severity === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={active}
              onClick={() => void setFilters({ severity: active ? null : s })}
              className={cn(
                "bg-card focus-visible:ring-ring/50 hover:bg-muted/30 rounded-xl border p-3.5 text-left transition-colors outline-none focus-visible:ring-3",
                active && "ring-foreground/30 ring-1",
              )}
            >
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                <Icon className="size-3.5" style={{ color: meta.color }} aria-hidden />
                {meta.label}
              </div>
              <div className="tabular mt-1.5 text-2xl font-semibold tracking-tight">{isLoading ? "–" : counts[s]}</div>
              <div className="text-muted-foreground mt-0.5 text-[11px]">{active ? "Filtering · click to clear" : "Click to filter"}</div>
            </button>
          );
        })}
        <div className={cn("bg-card rounded-xl border p-3.5 lg:col-span-1", tiles.length % 2 === 0 && "col-span-2")}>
          <div className="text-muted-foreground text-xs font-medium">{currencies.size > 1 ? "Clients affected" : "Money at stake"}</div>
          <div className="tabular mt-1.5 text-2xl font-semibold tracking-tight">
            {isLoading ? "–" : currencies.size > 1 ? new Set(alerts.map((a) => a.client_id)).size : formatMoney(stake, [...currencies][0] ?? "USD", { compact: true })}
          </div>
          <div className="text-muted-foreground mt-0.5 flex items-center gap-1 text-[11px]">
            {issues > 0 ? (
              <>
                <DatabaseZap className="size-3 text-[var(--warning)]" aria-hidden /> {issues} may be data gaps
              </>
            ) : currencies.size > 1 ? (
              "Mixed currencies, so no money total"
            ) : (
              `Across ${atRisk.length} adverse alert${atRisk.length === 1 ? "" : "s"}`
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 space-y-3">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)
        ) : error && !data ? null : shown.length === 0 ? (
          <Card className="items-center gap-2 py-14 text-center">
            <BellOff className="text-muted-foreground size-6" aria-hidden />
            <div className="text-sm font-medium">{severity ? `No ${SEVERITY[severity].label.toLowerCase()} alerts` : "No alerts"}</div>
            <p className="text-muted-foreground max-w-sm text-sm">
              {all ? "Nothing unusual across the portfolio." : `Nothing unusual for ${info?.name ?? "this client"} in the data window.`}
              {!expected && " Moves during planned promotions are hidden; switch on “Show expected” to see them."}
            </p>
            {/* One obvious next step, and the only primary button on this view. */}
            <div className="mt-2">
              {severity && alerts.length > 0 ? (
                <Button onClick={() => setFilters({ severity: null })}>Show all severities</Button>
              ) : !expected ? (
                <Button onClick={() => setFilters({ expected: true })}>
                  <Eye aria-hidden /> Show expected moves
                </Button>
              ) : (
                <Button asChild>
                  <ScopedLink href={`/workspace/copilot?q=${encodeURIComponent("What changed in the last 7 days compared with the week before?")}`}>
                    <Bot aria-hidden /> Ask the copilot what changed
                  </ScopedLink>
                </Button>
              )}
            </div>
          </Card>
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            {shown.map((a, i) => (
              <AlertCard key={a.id} alert={a} showClient={all} index={i} />
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

function MethodPopover({ method }: { method?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground hover:bg-muted/40 focus-visible:ring-ring/50 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs outline-none focus-visible:ring-2"
        >
          <Info className="size-3.5" aria-hidden /> How alerts work
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(28rem,calc(100vw-2rem))] text-xs leading-relaxed">
        <div className="mb-1.5 text-sm font-medium">Detection method</div>
        <p className="text-muted-foreground">
          Each client × platform × metric series is weekday-adjusted, compared with a rolling 28-day median, and scored with a robust z
          (median absolute deviation). Days with |z| ≥ 3.5 and enough volume are flagged, consecutive days merge into one alert, and
          conversion-based alerts must also clear a Poisson noise test. Drivers come from exact decompositions (CPA = CPC ÷ CVR, spend =
          impressions × CPM). No language model is involved in finding or quantifying an alert.
        </p>
        {method && (
          <details className="mt-2">
            <summary className="text-muted-foreground cursor-pointer select-none">Engine notes</summary>
            <pre className="bg-muted/40 mt-1.5 max-h-60 overflow-auto rounded-md border p-2 font-mono text-[10.5px] whitespace-pre-wrap">{method.trim()}</pre>
          </details>
        )}
      </PopoverContent>
    </Popover>
  );
}
