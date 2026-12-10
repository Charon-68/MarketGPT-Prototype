"use client";

import { ArrowRight, Bot, Fingerprint, Hand, Loader2, Minus, Sparkles, type LucideIcon } from "lucide-react";

import { SectionTitle } from "@/components/app/page-header";
import { PlatformIcon } from "@/components/app/platform-icon";
import { StatusBadge } from "@/components/dq/status";
import { REQUIRED, TARGET_LABEL, type MappingMethod, type UploadResponse } from "@/components/upload/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Client } from "@/lib/types";
import { PLATFORM_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useDelayedBusy } from "@/hooks/use-delayed-busy";

const IGNORE = "__ignore__";

const METHOD: Record<MappingMethod, { icon: LucideIcon; label: string; hint: string }> = {
  fingerprint: { icon: Fingerprint, label: "Fingerprint", hint: "Header set matches a known platform export; mapped exactly." },
  fuzzy: { icon: Sparkles, label: "Fuzzy", hint: "Matched against a synonyms table (rapidfuzz) plus type sniffing." },
  llm: { icon: Bot, label: "LLM", hint: "Suggested by the model for a field the rules could not place." },
  none: { icon: Minus, label: "Unmapped", hint: "No confident match; this column will be ignored unless you map it." },
  manual: { icon: Hand, label: "You", hint: "Set by you." },
};

export type MappingState = Record<string, { target: string | null; method: MappingMethod; confidence: number }>;

export function MappingStep({
  upload,
  mapping,
  setMapping,
  client,
  setClient,
  platform,
  setPlatform,
  clients,
  onConfirm,
  onBack,
  confirming,
}: {
  upload: UploadResponse;
  mapping: MappingState;
  setMapping: (m: MappingState) => void;
  client: string;
  setClient: (c: string) => void;
  platform: string;
  setPlatform: (p: string) => void;
  clients: Client[];
  onConfirm: () => void;
  onBack: () => void;
  confirming: boolean;
}) {
  const spin = useDelayedBusy(confirming);
  const used = new Map<string, number>();
  for (const v of Object.values(mapping)) if (v.target) used.set(v.target, (used.get(v.target) ?? 0) + 1);
  const missingRequired = REQUIRED.filter((t) => !used.has(t));
  const missingOptional = upload.targets.filter((t) => !REQUIRED.includes(t) && !used.has(t));
  const dupes = [...used.entries()].filter(([, n]) => n > 1).map(([t]) => t);
  const canConfirm = !missingRequired.length && !dupes.length && !!client && !!platform;
  const guessLabel = upload.platform_guess ? PLATFORM_LABEL[upload.platform_guess] ?? upload.platform_guess : null;

  const rows = upload.mapping
    .map((m) => ({ ...m, ...mapping[m.source_col] }))
    .sort((a, b) => Number(!a.target) - Number(!b.target));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <Card className="flex-row items-center gap-3 px-4 py-3.5">
          <div className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg border">
            {upload.platform_guess ? <PlatformIcon platform={upload.platform_guess} className="size-5 text-[11px]" /> : <Minus className="size-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-muted-foreground text-xs font-medium">Detected platform</div>
            <div className="text-sm font-semibold">{guessLabel ?? "Unknown"}</div>
          </div>
          <Confidence value={upload.confidence} wide />
        </Card>
        <Card className="gap-0 px-4 py-3.5">
          <div className="text-muted-foreground text-xs font-medium">File</div>
          <div className="truncate font-mono text-sm">{upload.filename}</div>
          <div className="text-muted-foreground text-[11px]">
            {upload.rows.toLocaleString("en-US")} rows · {upload.columns.length} columns
          </div>
        </Card>
        <Card className="gap-1.5 px-4 py-3.5">
          <div className="text-muted-foreground text-xs font-medium">Required fields</div>
          {missingRequired.length ? (
            <div className="flex flex-wrap gap-1.5">
              {missingRequired.map((t) => (
                <StatusBadge key={t} tone="error" label={`${TARGET_LABEL[t]} unmapped`} />
              ))}
            </div>
          ) : (
            <StatusBadge tone="pass" label="Date, campaign and spend all mapped" />
          )}
          {missingOptional.length > 0 && (
            <div className="text-muted-foreground text-[11px]">Optional, not mapped: {missingOptional.map((t) => TARGET_LABEL[t] ?? t).join(", ")}</div>
          )}
        </Card>
      </div>

      {upload.note && <p className="text-muted-foreground text-xs">{upload.note}</p>}

      <Card className="gap-0 py-4">
        <CardContent className="px-0">
          <div className="px-4">
            <SectionTitle hint="Edit any target. Columns left unmapped are ignored. Nothing is written until you confirm.">Column mapping</SectionTitle>
          </div>
          <div className="text-muted-foreground hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_20px_200px_150px] gap-4 border-y px-4 py-2 text-xs font-medium md:grid">
            <span>Source column</span>
            <span>Sample values</span>
            <span />
            <span>Maps to</span>
            <span>Method · confidence</span>
          </div>
          {rows.map((r) => {
            const m = METHOD[r.method] ?? METHOD.none;
            const dupe = r.target && dupes.includes(r.target);
            return (
              <div
                key={r.source_col}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 border-b px-4 py-2.5 last:border-b-0 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_16px_190px_170px] md:items-center",
                  !r.target && "bg-muted/20",
                )}
              >
                <div className="min-w-0">
                  <div className={cn("truncate font-mono text-[13px]", !r.target && "text-muted-foreground")}>{r.source_col}</div>
                </div>
                <div className="col-span-2 flex min-w-0 flex-wrap gap-1 md:col-span-1">
                  {r.sample.slice(0, 3).map((s, i) => (
                    <span key={i} className="bg-muted/60 text-muted-foreground max-w-[160px] truncate rounded border px-1.5 py-px font-mono text-[11px]">
                      {s || "∅"}
                    </span>
                  ))}
                </div>
                <ArrowRight className="text-muted-foreground/60 hidden size-3.5 md:block" />
                <div className="col-span-2 row-start-3 md:col-span-1 md:row-start-auto">
                  <Select
                    value={r.target ?? IGNORE}
                    onValueChange={(v) =>
                      setMapping({ ...mapping, [r.source_col]: { target: v === IGNORE ? null : v, method: "manual", confidence: 1 } })
                    }
                  >
                    <SelectTrigger size="sm" className={cn("w-full", dupe && "border-[var(--critical)]", !r.target && "text-muted-foreground")} aria-label={`Target for ${r.source_col}`}>
                      <SelectValue>{r.target ? (TARGET_LABEL[r.target] ?? r.target) : "Ignore this column"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={IGNORE}>Ignore this column</SelectItem>
                      <SelectSeparator />
                      {upload.targets.map((t) => (
                        <SelectItem key={t} value={t}>
                          <span>{TARGET_LABEL[t] ?? t}</span>
                          {REQUIRED.includes(t) && <span className="text-muted-foreground text-[10px]">required</span>}
                          {used.has(t) && r.target !== t && <span className="text-muted-foreground text-[10px]">in use</span>}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {dupe && <div className="mt-1 text-[11px] text-[var(--critical)]">Mapped twice</div>}
                </div>
                <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 md:col-start-auto md:row-start-auto md:justify-start">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className={cn(
                          "inline-flex h-5 items-center gap-1 rounded-full border px-1.5 text-[11px] font-medium",
                          r.method === "llm" && "border-[color-mix(in_oklch,var(--brand)_45%,transparent)] text-[color-mix(in_oklch,var(--brand)_70%,var(--foreground))]",
                          r.method === "none" && "text-muted-foreground border-dashed",
                        )}
                      >
                        <m.icon className="size-3" />
                        {m.label}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{m.hint}</TooltipContent>
                  </Tooltip>
                  {r.method !== "none" && r.method !== "manual" && <Confidence value={r.confidence} />}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card className="sticky bottom-3 z-10 flex-col gap-3 px-4 py-3 shadow-lg md:flex-row md:items-center">
        <div className="grid flex-1 grid-cols-2 gap-3 md:flex md:items-center">
          <label className="flex flex-col gap-1 md:flex-row md:items-center md:gap-2">
            <span className="text-muted-foreground text-xs font-medium">Client</span>
            <Select value={client} onValueChange={setClient}>
              <SelectTrigger size="sm" className="w-full md:w-48">
                <SelectValue placeholder="Choose client" />
              </SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.client_id} value={c.client_id}>
                    {c.name} <span className="text-muted-foreground text-[10px]">{c.reporting_currency}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1 md:flex-row md:items-center md:gap-2">
            <span className="text-muted-foreground text-xs font-medium">Platform</span>
            <Select value={platform} onValueChange={setPlatform}>
              <SelectTrigger size="sm" className="w-full md:w-40">
                <SelectValue placeholder="Choose platform" />
              </SelectTrigger>
              <SelectContent>
                {["meta", "google", "tiktok"].map((p) => (
                  <SelectItem key={p} value={p}>
                    <PlatformIcon platform={p} />
                    {PLATFORM_LABEL[p]}
                    {p === upload.platform_guess && <span className="text-muted-foreground text-[10px]">detected</span>}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onBack} disabled={confirming}>
            Start over
          </Button>
          <Button size="sm" onClick={onConfirm} disabled={!canConfirm || confirming} className="flex-1 md:flex-none">
            {spin ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : null}
            {confirming ? "Normalising…" : "Confirm & normalise"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function Confidence({ value, wide }: { value: number; wide?: boolean }) {
  const pct = Math.round((value ?? 0) * 100);
  return (
    <span className="flex items-center gap-1.5" title={`Confidence ${pct}%`}>
      <span className={cn("bg-muted h-1 overflow-hidden rounded-full", wide ? "w-14" : "w-10")}>
        <span className="block h-full rounded-full bg-[var(--foreground)] opacity-70" style={{ width: `${pct}%` }} />
      </span>
      <span className="tabular text-muted-foreground text-[11px]">{pct}%</span>
    </span>
  );
}
