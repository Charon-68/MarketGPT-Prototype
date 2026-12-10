"use client";

import { AlertTriangle, Check, ChevronRight, Database, FunctionSquare, Loader2 } from "lucide-react";
import { useState } from "react";

import { SqlBlock } from "@/components/app/sql-sheet";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useDelayedBusy } from "@/hooks/use-delayed-busy";

import { columnLabel, formatCell, prettyToolName } from "./columns";
import type { Step } from "./types";

const PRESET_SHORT: Record<string, string> = {
  last_7d: "last 7 days",
  last_week: "last week",
  last_14d: "last 14 days",
  last_30d: "last 30 days",
  last_90d: "last 90 days",
  this_month: "month to date",
  last_month: "last month",
};

/** One-line, human summary of the arguments the model chose. */
function argsSummary(name: string, input: Record<string, unknown>): string[] {
  const arr = (k: string) => (Array.isArray(input[k]) ? (input[k] as string[]) : []);
  if (name === "query_metrics") {
    const out = [arr("metrics").join(", ")];
    if (arr("dimensions").length) out.push(`by ${arr("dimensions").join(" × ")}`);
    if (arr("platforms").length) out.push(arr("platforms").join(", "));
    const preset = String(input.date_preset ?? "");
    out.push(preset === "custom" ? `${input.start_date} → ${input.end_date}` : (PRESET_SHORT[preset] ?? preset));
    if (input.compare_to === "previous_period") out.push("vs previous period");
    return out.filter(Boolean);
  }
  if (name === "run_sql") return [String(input.purpose ?? "ad-hoc query")];
  if (name === "get_anomalies") return [input.since ? `since ${input.since}` : "last 30 days"];
  return [];
}

export function ToolCallCard({ step, currency, index }: { step: Step; currency: string; index: number }) {
  const [open, setOpen] = useState(false);
  const r = step.result;
  const pending = !r;
  const spin = useDelayedBusy(pending);
  const failed = !!r?.error;
  const rows = r?.rows ?? [];
  const cols = r?.columns ?? [];
  const summary = argsSummary(step.name, step.input);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="bg-card/60 rounded-lg border">
      <CollapsibleTrigger
        className="hover:bg-muted/40 focus-visible:ring-ring/50 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs outline-none focus-visible:ring-2"
        aria-label={`${open ? "Hide" : "Show"} details of step ${index + 1}: ${prettyToolName(step.name)}`}
      >
        <span
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-md border",
            pending && "text-muted-foreground",
            failed && "border-[var(--critical)]/40 text-[var(--critical)]",
            !pending && !failed && "text-[var(--good-text)]",
          )}
        >
          {pending ? (
            spin && <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : failed ? (
            <AlertTriangle className="size-3" aria-hidden />
          ) : (
            <Check className="size-3" aria-hidden />
          )}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="font-mono text-[11px] font-medium">{step.name}</span>
          <span className="text-muted-foreground hidden min-w-0 truncate sm:inline">{summary.join(" · ")}</span>
        </span>
        <span className="text-muted-foreground tabular shrink-0">
          {pending ? "running…" : failed ? "error" : `${rows.length} row${rows.length === 1 ? "" : "s"}`}
        </span>
        <ChevronRight className={cn("text-muted-foreground size-3.5 shrink-0 transition-transform", open && "rotate-90")} aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
        <div className="space-y-3 border-t px-3 py-3">
          <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            <span className="text-foreground/80 sm:hidden">{summary.join(" · ")}</span>
            {r?.resolved_date_range && <span>Range {formatRange(r.resolved_date_range)}</span>}
            {r?.compare_range && <span>vs {formatRange(r.compare_range)}</span>}
            {!pending && !failed && <span>{cols.length} columns</span>}
          </div>
          {failed && (
            <p className="rounded-md border border-[var(--critical)]/30 bg-[color-mix(in_oklch,var(--critical)_8%,transparent)] px-2.5 py-2 text-xs">
              <span className="font-medium text-[var(--critical)]">Tool error:</span> {r?.error}
              <span className="text-muted-foreground"> The model saw this error and could retry.</span>
            </p>
          )}
          <div>
            <div className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-[11px] font-medium">
              <FunctionSquare className="size-3" aria-hidden /> Arguments
            </div>
            <dl className="bg-muted/40 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 rounded-md border px-2.5 py-2 font-mono text-[11px]">
              {Object.entries(step.input)
                .filter(([, v]) => v !== null && v !== "" && !(Array.isArray(v) && v.length === 0))
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="min-w-0 break-words whitespace-pre-wrap">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
                  </div>
                ))}
            </dl>
          </div>
          {r?.sql && (
            <div>
              <div className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-[11px] font-medium">
                <Database className="size-3" aria-hidden /> SQL
              </div>
              <div className="max-h-72 overflow-auto rounded-lg">
                <SqlBlock sql={r.sql} compact />
              </div>
            </div>
          )}
          {!failed && rows.length > 0 && (
            <div>
              <div className="text-muted-foreground mb-1.5 text-[11px] font-medium">
                Result {rows.length > 8 && <span className="font-normal">(first 8 of {rows.length} rows)</span>}
              </div>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="bg-muted/40">
                      {cols.map((c) => (
                        <th key={c} scope="col" className="px-2 py-1.5 text-left font-medium whitespace-nowrap">
                          {columnLabel(c)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 8).map((row, i) => (
                      <tr key={i} className="border-t">
                        {row.map((v, j) => (
                          <td key={j} className={cn("px-2 py-1 whitespace-nowrap", typeof v === "number" && "tabular text-right")}>
                            {formatCell(v, cols[j], currency)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
