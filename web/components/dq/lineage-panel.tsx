"use client";

import { ArrowRight, Database, FileText } from "lucide-react";

import { SectionTitle } from "@/components/app/page-header";
import { ScopedLink } from "@/components/app/scoped-link";
import { PlatformIcon } from "@/components/app/platform-icon";
import { StatusBadge } from "@/components/dq/status";
import { humanize, parseJson, type Lineage } from "@/components/dq/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PLATFORM_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

const ORDER = ["meta", "google", "tiktok"];
const n = (v: number) => v.toLocaleString("en-US");

/** Source files → rows ingested / rejected / de-duplicated → warehouse rows. */
export function LineagePanel({ data, isLoading, client }: { data?: Lineage; isLoading: boolean; client: string }) {
  const files = (data?.files ?? [])
    .filter((f) => f.client_id === client)
    .sort((a, b) => ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform) || a.source_file.localeCompare(b.source_file));
  const tot = files.reduce(
    (s, f) => ({ rows_in: s.rows_in + f.rows_in, loaded: s.loaded + f.loaded, rejected: s.rejected + f.rejected, deduped: s.deduped + f.deduped }),
    { rows_in: 0, loaded: 0, rejected: 0, deduped: 0 },
  );
  const maxIn = Math.max(1, ...files.map((f) => f.rows_in));
  const balanced = tot.rows_in === tot.loaded + tot.rejected + tot.deduped;

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint="Every raw row is accounted for: rows in = loaded + rejected + de-duplicated."
          right={files.length ? <StatusBadge tone={balanced ? "pass" : "error"} label={balanced ? "Balanced" : "Unbalanced"} /> : null}
        >
          Lineage
        </SectionTitle>
        {isLoading ? (
          <Skeleton className="h-64" />
        ) : !files.length ? (
          <div className="text-muted-foreground flex flex-col items-center gap-3 py-8 text-center text-sm">
            No ingest records for this client.
            <Button variant="outline" size="sm" asChild>
              <ScopedLink href="/workspace/upload">Upload a CSV export</ScopedLink>
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
              <FlowNode icon={<FileText className="size-3.5" />} label="Source files" value={n(files.length)} sub={`${new Set(files.map((f) => f.platform)).size} platforms`} />
              <FlowArrow />
              <FlowNode label="Raw rows in" value={n(tot.rows_in)} sub="as received" />
              <FlowArrow />
              <FlowNode
                label="Removed"
                value={n(tot.rejected + tot.deduped)}
                sub={
                  <>
                    {n(tot.rejected)} rejected · {n(tot.deduped)} de-duped
                  </>
                }
                muted
              />
              <FlowArrow />
              <FlowNode icon={<Database className="size-3.5" />} label="Warehouse rows" value={n(tot.loaded)} sub="fct_ad_daily" accent />
            </div>

            <div className="mt-5 space-y-px overflow-hidden rounded-lg border">
              <div className="bg-muted/40 text-muted-foreground hidden grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_64px_64px_64px_70px] gap-3 px-3 py-2 text-[11px] font-medium md:grid">
                <span>Source file</span>
                <span>Row flow</span>
                <span className="text-right">In</span>
                <span className="text-right">Rejected</span>
                <span className="text-right">De-duped</span>
                <span className="text-right">Loaded</span>
              </div>
              {files.map((f) => {
                const reasons = parseJson<Record<string, number>>(f.rejected_reasons_json, {});
                const handled = parseJson<string[]>(f.handled_json, []);
                const pct = (v: number) => (f.rows_in ? (v / f.rows_in) * 100 : 0);
                const name = f.source_file.split("/").pop() ?? f.source_file;
                return (
                  <div key={f.source_file} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 border-t px-3 py-2.5 first:border-t-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_64px_64px_64px_70px] md:items-center md:first:border-t">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <PlatformIcon platform={f.platform} />
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="truncate font-mono text-xs">{name}</span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {f.source_file} · {PLATFORM_LABEL[f.platform]} · {f.currency_declared ?? "?"} declared, {f.currency_master ?? "?"} master
                          </TooltipContent>
                        </Tooltip>
                      </div>
                      {(handled.length > 0 || Object.keys(reasons).length > 0) && (
                        <div className="mt-1.5 ml-6 flex flex-wrap gap-1">
                          {Object.entries(reasons).map(([k, v]) => (
                            <span key={k} className="rounded border border-[color-mix(in_oklch,var(--critical)_35%,transparent)] px-1 py-px text-[10px] text-[var(--critical)]">
                              {v} × {humanize(k).toLowerCase()}
                            </span>
                          ))}
                          {handled.map((h) => (
                            <span key={h} className="bg-muted text-muted-foreground rounded px-1 py-px text-[10px]">
                              {humanize(h).toLowerCase()}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="text-right md:hidden">
                      <span className="tabular text-sm font-medium">{n(f.loaded)}</span>
                      <span className="text-muted-foreground text-[11px]"> / {n(f.rows_in)}</span>
                    </div>
                    <div className="col-span-2 md:col-span-1" aria-hidden>
                      <div className="flex h-2 overflow-hidden rounded-full" style={{ width: `${Math.max(4, (f.rows_in / maxIn) * 100)}%` }}>
                      <span className="h-full bg-[var(--brand)]" style={{ width: `${pct(f.loaded)}%` }} />
                      <span className="h-full bg-[var(--critical)]" style={{ width: `${pct(f.rejected)}%` }} />
                      <span
                        className="bg-muted-foreground/50 h-full"
                        style={{ width: `${pct(f.deduped)}%`, backgroundImage: "repeating-linear-gradient(135deg, transparent 0 2px, color-mix(in oklch, var(--background) 50%, transparent) 2px 4px)" }}
                      />
                      </div>
                    </div>
                    <Num v={f.rows_in} />
                    <Num v={f.rejected} tone={f.rejected ? "bad" : undefined} />
                    <Num v={f.deduped} />
                    <Num v={f.loaded} strong />
                  </div>
                );
              })}
            </div>
            <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--brand)]" /> Loaded</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-[var(--critical)]" /> Rejected</span>
              <span className="flex items-center gap-1.5"><span className="bg-muted-foreground/50 size-2 rounded-full" /> De-duplicated (older pull of a restated day)</span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Num({ v, strong, tone }: { v: number; strong?: boolean; tone?: "bad" }) {
  return (
    <span
      className={cn(
        "tabular hidden text-right text-xs md:block",
        strong && "font-semibold",
        !v && "text-muted-foreground/60",
        tone === "bad" && "font-medium text-[var(--critical)]",
      )}
    >
      {n(v)}
    </span>
  );
}

function FlowNode({ label, value, sub, icon, accent, muted }: { label: string; value: string; sub: React.ReactNode; icon?: React.ReactNode; accent?: boolean; muted?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2.5",
        accent && "border-[color-mix(in_oklch,var(--brand)_45%,transparent)] bg-[color-mix(in_oklch,var(--brand)_9%,transparent)]",
        muted && "bg-muted/30",
      )}
    >
      <div className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-medium">
        {icon}
        {label}
      </div>
      <div className="tabular mt-1 text-xl font-semibold tracking-tight">{value}</div>
      <div className="text-muted-foreground text-[11px]">{sub}</div>
    </div>
  );
}

function FlowArrow() {
  return (
    <div className="text-muted-foreground/60 hidden items-center sm:flex" aria-hidden>
      <ArrowRight className="size-4" />
    </div>
  );
}
