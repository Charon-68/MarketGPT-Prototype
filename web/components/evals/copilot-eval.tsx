"use client";

import { FlaskConical, KeyRound } from "lucide-react";
import { useState } from "react";

import { SectionTitle } from "@/components/app/page-header";
import { StatusBadge } from "@/components/dq/status";
import { CLIENT_NAME, pct, type EvalsResponse } from "@/components/evals/types";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/** Categories in api/evals/golden.yaml (AI_SPEC §7). */
const CATEGORIES = ["lookup", "comparison", "trend", "ranking", "ratio", "dates", "ambiguity", "out_of_scope", "injection", "fabrication_trap"];
const label = (c: string) => c.replace(/_/g, " ");

export function CopilotEvalCard({ data }: { data: EvalsResponse }) {
  const r = data.copilot;
  const [filter, setFilter] = useState<"failed" | "all">("failed");

  if (!r) {
    return (
      <Card className="gap-0 py-4">
        <CardContent className="px-4">
          <SectionTitle hint="Golden question set graded against SQL ground truth, deterministically">Copilot golden set</SectionTitle>
          <div className="flex flex-col items-center rounded-lg border border-dashed px-6 py-8 text-center">
            <div className="bg-muted mb-3 flex size-10 items-center justify-center rounded-lg border">
              <KeyRound className="size-4" />
            </div>
            <div className="text-sm font-medium">Copilot evals run once the API key is configured</div>
            <p className="text-muted-foreground mt-1 max-w-lg text-xs leading-relaxed">
              Each case runs the live copilot, executes the gold SQL and passes only if a cited number matches within tolerance, the right entity is named, or the copilot declines when the data does not exist. No results are shown until a real run has happened.
            </p>
            <code className="bg-muted mt-3 rounded-md border px-2 py-1 font-mono text-[11px]">cd api &amp;&amp; uv run python -m evals.run</code>
            <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-1.5">
              {CATEGORIES.map((c) => (
                <span key={c} className="text-muted-foreground rounded-full border border-dashed px-2 py-0.5 text-[11px]">
                  {label(c)}
                </span>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const cats = Object.entries(r.by_category).sort(([a], [b]) => CATEGORIES.indexOf(a) - CATEGORIES.indexOf(b));
  const cases = filter === "failed" ? r.cases.filter((c) => !c.pass) : r.cases;
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint={`Prompt ${r.prompt_version}${r.model ? ` · ${r.model}` : ""} · run ${new Date(r.timestamp).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}
          right={<StatusBadge tone={r.score >= 0.9 ? "pass" : r.score >= 0.75 ? "warn" : "error"} label={`${r.passed}/${r.n} passed`} />}
        >
          Copilot golden set
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Stat k="Score" v={pct(r.score)} big />
          <Stat k="Verified answers" v={pct(r.verified_rate)} />
          <Stat k="Latency p50" v={r.latency_p50_s != null ? `${r.latency_p50_s.toFixed(1)}s` : "–"} />
          <Stat k="Latency p95" v={r.latency_p95_s != null ? `${r.latency_p95_s.toFixed(1)}s` : "–"} />
          <Stat k="Run cost" v={`$${r.cost_usd.toFixed(2)}`} />
        </div>

        <div className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {cats.map(([c, v]) => (
            <div key={c} className="grid grid-cols-[110px_minmax(0,1fr)_52px] items-center gap-2 text-xs">
              <span className="truncate capitalize">{label(c)}</span>
              <span className="bg-muted h-1.5 overflow-hidden rounded-full">
                <span className="block h-full rounded-full bg-[var(--brand)]" style={{ width: `${v.score * 100}%` }} />
              </span>
              <span className="tabular text-muted-foreground text-right">
                {v.passed}/{v.n}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-5 mb-2 flex items-center justify-between">
          <span className="text-xs font-medium">Cases</span>
          <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <TabsList className="h-7">
              <TabsTrigger value="failed" className="px-2 text-[11px]">Failures</TabsTrigger>
              <TabsTrigger value="all" className="px-2 text-[11px]">All</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="divide-y rounded-lg border">
          {cases.length === 0 && <div className="text-muted-foreground px-3 py-6 text-center text-xs">No failures in this run.</div>}
          {cases.map((c) => (
            <div key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[80px_minmax(0,1fr)_auto] sm:items-center">
              <StatusBadge tone={c.pass ? "pass" : "error"} label={c.pass ? "Pass" : "Fail"} />
              <div className="min-w-0">
                <div className="truncate text-sm">{c.question}</div>
                <div className="text-muted-foreground truncate text-[11px]">
                  <span className="font-mono">{c.id}</span> · {label(c.category)} · {CLIENT_NAME[c.client_id] ?? c.client_id}
                  {c.reason && <> · {c.reason}</>}
                </div>
              </div>
              <div className="text-muted-foreground col-span-2 flex gap-3 text-[11px] sm:col-span-1">
                {c.verification && <span>{c.verification}</span>}
                {c.latency_s != null && <span className="tabular">{c.latency_s.toFixed(1)}s</span>}
              </div>
            </div>
          ))}
        </div>

        {data.history.length > 1 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
              <FlaskConical className="size-3.5" /> Version history
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.history.map((h) => (
                <span key={h.file} className="rounded-md border px-2 py-1 text-[11px]">
                  <span className="font-mono">{h.prompt_version}</span>{" "}
                  <span className="tabular font-medium">{h.score != null ? pct(h.score) : "–"}</span>
                  <span className="text-muted-foreground"> · {h.timestamp ? new Date(h.timestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ k, v, big }: { k: string; v: string; big?: boolean }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <div className="text-muted-foreground text-[11px] font-medium">{k}</div>
      <div className={cn("tabular font-semibold tracking-tight", big ? "text-xl" : "text-lg")}>{v}</div>
    </div>
  );
}
