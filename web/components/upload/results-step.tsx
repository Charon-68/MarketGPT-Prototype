"use client";

import { ArrowRight, RotateCcw } from "lucide-react";
import { motion } from "motion/react";

import { SectionTitle } from "@/components/app/page-header";
import { PlatformIcon } from "@/components/app/platform-icon";
import { SqlSheet } from "@/components/app/sql-sheet";
import { StatusBadge } from "@/components/dq/status";
import { humanize } from "@/components/dq/types";
import { KPI_META, type ConfirmResponse } from "@/components/upload/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatMetric, PLATFORM_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

const PREVIEW_COLS: { key: string; label: string; format?: string; mono?: boolean }[] = [
  { key: "date", label: "Date", mono: true },
  { key: "campaign_name", label: "Campaign" },
  { key: "campaign_id", label: "Campaign ID", mono: true },
  { key: "spend", label: "Spend", format: "currency2" },
  { key: "impressions", label: "Impr.", format: "int" },
  { key: "clicks", label: "Clicks", format: "int" },
  { key: "conversions", label: "Conv.", format: "number" },
  { key: "conversion_value", label: "Value", format: "currency" },
  { key: "dq_flags", label: "Flags" },
];

export function ResultsStep({
  res,
  currency,
  clientName,
  onReset,
}: {
  res: ConfirmResponse;
  currency: string;
  clientName: string;
  onReset: () => void;
}) {
  const st = res.stats;
  const kpis = res.kpis?.row ? res.kpis.columns.map((c, i) => ({ key: c, value: res.kpis!.row![i] })) : [];
  const hasRevenue = kpis.some((k) => k.key === "revenue" && (k.value ?? 0) > 0);
  const shownKpis = kpis.filter((k) => KPI_META[k.key] && (hasRevenue || !["revenue", "roas"].includes(k.key)));
  const flags = Object.entries(res.flags).sort(([, a], [, b]) => b - a);
  const camp = res.by_campaign;
  const ci = (c: string) => camp?.columns.indexOf(c) ?? -1;
  const maxSpend = Math.max(1, ...(camp?.rows.map((r) => Number(r[ci("spend")] ?? 0)) ?? [0]));

  return (
    <div className="space-y-4">
      <Card className="flex-col gap-3 px-4 py-4 md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg border">
            <PlatformIcon platform={st.platform} className="size-5 text-[11px]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate font-mono text-sm">{st.source_file.replace(/^upload:/, "")}</span>
              <StatusBadge
                tone={res.reconciles ? "pass" : "error"}
                label={res.reconciles ? "Row counts reconcile" : "Row counts do not reconcile"}
              />
            </div>
            <div className="text-muted-foreground mt-0.5 text-xs">
              {clientName} · {PLATFORM_LABEL[st.platform]} ·{" "}
              {res.date_range.start && res.date_range.end
                ? `${formatDate(res.date_range.start)} – ${formatDate(res.date_range.end, { day: "numeric", month: "short", year: "numeric" })}`
                : "no dated rows"}
              {st.currency_master && (
                <>
                  {" "}
                  · {st.currency_declared ? `${st.currency_declared} declared` : "no currency column"}, {st.currency_master} account
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <SqlSheet sql={res.kpis?.sql ? [res.kpis.sql] : undefined} />
          <Button variant="outline" size="sm" onClick={onReset}>
            <RotateCcw /> Upload another
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <FlowTile label="Rows in" value={st.rows_in} />
        <FlowTile label="Loaded" value={st.loaded} accent />
        <FlowTile label="Rejected" value={st.rejected} bad={st.rejected > 0} />
        <FlowTile label="De-duplicated" value={st.deduped} />
      </div>

      {shownKpis.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
          {shownKpis.map((k, i) => {
            const meta = KPI_META[k.key];
            const compact = meta.format === "currency" || meta.format === "int";
            return (
              <motion.div key={k.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.035, duration: 0.28 }}>
                <Card className="h-full gap-0 px-3.5 py-3" title={formatMetric(k.value, meta.format, currency)}>
                  <div className="text-muted-foreground text-xs font-medium">{meta.label}</div>
                  <div className="tabular mt-1.5 text-xl font-semibold tracking-tight">{formatMetric(k.value, meta.format, currency, compact)}</div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-0 py-4">
          <CardContent className="px-4">
            <SectionTitle hint="Rows are kept and flagged, so totals still include them.">Data-quality flags</SectionTitle>
            {flags.length === 0 ? (
              <StatusBadge tone="pass" label="No rows flagged" />
            ) : (
              <div className="space-y-2">
                {flags.map(([f, n]) => (
                  <div key={f} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <StatusBadge tone="info" label={humanize(f)} />
                      <code className="text-muted-foreground truncate font-mono text-[11px]">{f}</code>
                    </div>
                    <span className="tabular text-sm font-medium">
                      {n.toLocaleString("en-US")} <span className="text-muted-foreground text-xs font-normal">rows</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {st.handled.length > 0 && (
              <div className="mt-4">
                <div className="text-muted-foreground mb-1.5 text-xs font-medium">Normalised on the way in</div>
                <div className="flex flex-wrap gap-1.5">
                  {st.handled.map((h) => (
                    <span key={h} className="bg-muted text-muted-foreground rounded-md border px-1.5 py-0.5 text-[11px]">
                      {humanize(h)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        <Card className="gap-0 py-4">
          <CardContent className="px-4">
            <SectionTitle hint="Rows with a missing required field are rejected, never imputed.">Rejected rows</SectionTitle>
            {res.rejected.length === 0 ? (
              <div className="flex flex-col items-start gap-2">
                <StatusBadge tone="pass" label="No rows rejected" />
                <p className="text-muted-foreground text-xs">
                  Every one of the {st.rows_in.toLocaleString("en-US")} rows parsed with a date, a campaign and a spend value.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {Object.entries(st.rejected_reasons).map(([k, v]) => (
                    <StatusBadge key={k} tone="error" label={`${v} × ${humanize(k).toLowerCase()}`} />
                  ))}
                </div>
                <RawTable rows={res.rejected} />
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {camp && camp.rows.length > 0 && (
        <Card className="gap-0 py-4">
          <CardContent className="px-4">
            <SectionTitle hint={`Computed by the same semantic layer as the dashboard · top ${camp.rows.length} by spend`}>By campaign</SectionTitle>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[46%]">Campaign</TableHead>
                  <TableHead className="text-right">Spend</TableHead>
                  <TableHead className="text-right">Conv.</TableHead>
                  {hasRevenue && <TableHead className="text-right">ROAS</TableHead>}
                  <TableHead className="text-right">CPA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {camp.rows.map((r) => {
                  const spend = Number(r[ci("spend")] ?? 0);
                  return (
                    <TableRow key={String(r[ci("campaign_name")])}>
                      <TableCell className="max-w-0">
                        <div className="truncate font-medium">{String(r[ci("campaign_name")])}</div>
                        <div className="bg-muted mt-1.5 h-1 overflow-hidden rounded-full">
                          <div className="h-full rounded-full" style={{ width: `${(spend / maxSpend) * 100}%`, background: `var(--series-${st.platform})`, opacity: 0.6 }} />
                        </div>
                      </TableCell>
                      <TableCell className="tabular text-right">{formatMetric(spend, "currency", currency, true)}</TableCell>
                      <TableCell className="tabular text-right">{formatMetric(r[ci("conversions")] as number, "number", currency)}</TableCell>
                      {hasRevenue && <TableCell className="tabular text-right">{formatMetric(r[ci("roas")] as number, "ratio", currency)}</TableCell>}
                      <TableCell className="tabular text-right">{formatMetric(r[ci("cpa")] as number, "currency2", currency)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card className="gap-0 py-4">
        <CardContent className="px-4">
          <SectionTitle
            hint={`First ${res.preview.length} rows in the common schema (fct_ad_daily), spend converted to ${currency}.`}
            right={
              <span className="text-muted-foreground hidden items-center gap-1 text-xs sm:flex">
                raw <ArrowRight className="size-3" /> normalised
              </span>
            }
          >
            Normalised preview
          </SectionTitle>
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                {PREVIEW_COLS.map((c) => (
                  <TableHead key={c.key} className={cn("h-8 text-xs", c.format && "text-right")}>
                    {c.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {res.preview.map((row, i) => (
                <TableRow key={i}>
                  {PREVIEW_COLS.map((c) => {
                    const v = row[c.key];
                    if (c.key === "dq_flags") {
                      const fl = Array.isArray(v) ? (v as string[]) : [];
                      return (
                        <TableCell key={c.key}>
                          {fl.length ? (
                            <div className="flex gap-1">
                              {fl.map((f) => (
                                <span key={f} className="bg-muted text-muted-foreground rounded px-1 py-px font-mono text-[10px]">
                                  {f}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">–</span>
                          )}
                        </TableCell>
                      );
                    }
                    return (
                      <TableCell
                        key={c.key}
                        className={cn("max-w-[220px] truncate", c.format && "tabular text-right", c.mono && "text-muted-foreground font-mono text-[11px]")}
                      >
                        {c.format ? formatMetric(v as number, c.format, currency) : String(v ?? "–")}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function FlowTile({ label, value, accent, bad }: { label: string; value: number; accent?: boolean; bad?: boolean }) {
  return (
    <div
      className={cn(
        "bg-card rounded-lg border px-3 py-2.5",
        accent && "border-[color-mix(in_oklch,var(--brand)_45%,transparent)] bg-[color-mix(in_oklch,var(--brand)_8%,var(--card))]",
      )}
    >
      <div className="text-muted-foreground text-[11px] font-medium">{label}</div>
      <div className={cn("tabular text-lg font-semibold", bad && "text-[var(--critical)]", !value && !accent && "text-muted-foreground")}>{value.toLocaleString("en-US")}</div>
    </div>
  );
}

function RawTable({ rows }: { rows: Record<string, string>[] }) {
  const cols = Object.keys(rows[0] ?? {}).slice(0, 6);
  return (
    <Table className="text-xs">
      <TableHeader>
        <TableRow>
          {cols.map((c) => (
            <TableHead key={c} className="h-8 text-xs">
              {c}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r, i) => (
          <TableRow key={i}>
            {cols.map((c) => (
              <TableCell key={c} className="max-w-[160px] truncate font-mono text-[11px]">
                {r[c] || "∅"}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
