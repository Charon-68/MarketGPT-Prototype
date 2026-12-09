"use client";

import { Activity } from "lucide-react";

import { SectionTitle } from "@/components/app/page-header";
import { ScopedLink } from "@/components/app/scoped-link";
import { StatusBadge } from "@/components/dq/status";
import { pct, type Telemetry } from "@/components/evals/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { compactNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Rec = {
  ts: string;
  task: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  latency_ms: number;
  cost_usd: number;
  stop_reason: string | null;
  prompt_version: string;
  ok: boolean;
  error?: string | null;
  fallback?: boolean;
};

const ms = (v: number | null | undefined) => (v == null ? "–" : v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${Math.round(v)}ms`);
const usd = (v: number | null | undefined) => (v == null ? "–" : v < 0.01 && v > 0 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`);

export function AiOps({ data, isLoading }: { data?: Telemetry; isLoading: boolean }) {
  if (isLoading || !data) return <Skeleton className="h-96 rounded-xl" />;
  const empty = data.calls === 0;
  const capUse = data.daily_token_cap ? data.tokens_today / data.daily_token_cap : 0;
  const tiles = [
    { k: "Model calls", v: data.calls.toLocaleString("en-US"), sub: `${data.errors} errors · ${data.refusals} refusals` },
    { k: "Tokens today", v: compactNumber(data.tokens_today), sub: `of ${compactNumber(data.daily_token_cap)} daily cap`, bar: capUse },
    { k: "Cost", v: usd(data.cost_usd), sub: "since the API process started" },
    { k: "Latency p50", v: ms(data.latency_p50_ms), sub: "successful calls" },
    { k: "Latency p95", v: ms(data.latency_p95_ms), sub: "successful calls" },
    { k: "Cache hit rate", v: data.cache_hit_ratio == null ? "–" : pct(data.cache_hit_ratio), sub: "input tokens read from prompt cache" },
  ];
  const byTask = Object.entries(data.by_task);
  const recent = data.recent as unknown as Rec[];

  return (
    <div className="space-y-4">
      <Card className="flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg border">
            <Activity className="size-4" />
          </div>
          <div className="min-w-0">
            <div className="font-mono text-sm">{data.model}</div>
            <div className="text-muted-foreground text-xs">
              Prompts: {Object.entries(data.prompt_versions).map(([t, v]) => `${t} ${v}`).join(" · ")}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge tone={data.live_available ? "pass" : "warn"} label={data.live_available ? "Live model available" : "No API key configured"} />
          {data.demo_mode && <StatusBadge tone="info" label="Demo mode: recorded answers" />}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <Card key={t.k} className="gap-0 px-4 py-3.5">
            <div className="text-muted-foreground text-xs font-medium">{t.k}</div>
            <div className={cn("tabular mt-1.5 text-2xl font-semibold tracking-tight", empty && "text-muted-foreground")}>{t.v}</div>
            {t.bar !== undefined && (
              <div className="bg-muted mt-1.5 h-1 overflow-hidden rounded-full">
                <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.min(1, t.bar) * 100}%` }} />
              </div>
            )}
            <div className="text-muted-foreground mt-1 text-[11px]">{t.sub}</div>
          </Card>
        ))}
      </div>

      {empty ? (
        <Card className="items-center border-dashed px-6 py-10 text-center">
          <div className="text-sm font-medium">No live model calls recorded yet</div>
          <p className="text-muted-foreground max-w-lg text-xs leading-relaxed">
            Telemetry is recorded per call (tokens, cache reads, latency, cost, stop reason) once the copilot, report or advisor calls the model.
            {data.demo_mode
              ? " The API is in demo mode, so the AI screens are serving recorded answers and nothing here is billed."
              : !data.live_available
                ? " Add the model key (GEMINI_API_KEY, or ANTHROPIC_API_KEY with LLM_PROVIDER=anthropic) to api/.env to enable live calls."
                : ""}
          </p>
          <Button variant="outline" size="sm" className="mt-2" asChild>
            <ScopedLink href="/workspace/copilot">Open the copilot</ScopedLink>
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="h-fit gap-0 py-4">
            <CardContent className="px-4">
              <SectionTitle>By task</SectionTitle>
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8">Task</TableHead>
                    <TableHead className="h-8 text-right">Calls</TableHead>
                    <TableHead className="h-8 text-right">Cost</TableHead>
                    <TableHead className="h-8 text-right">Avg latency</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {byTask.map(([t, v]) => (
                    <TableRow key={t}>
                      <TableCell className="font-mono">{t}</TableCell>
                      <TableCell className="tabular text-right">{v.calls ?? 0}</TableCell>
                      <TableCell className="tabular text-right">{usd(v.cost_usd)}</TableCell>
                      <TableCell className="tabular text-right">{ms(v.avg_latency_ms)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <Card className="gap-0 py-4">
            <CardContent className="px-4">
              <SectionTitle hint="Most recent first">Recent calls</SectionTitle>
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8">Time</TableHead>
                    <TableHead className="h-8">Task</TableHead>
                    <TableHead className="h-8">Status</TableHead>
                    <TableHead className="h-8 text-right">In / cached / out</TableHead>
                    <TableHead className="h-8 text-right">Latency</TableHead>
                    <TableHead className="h-8 text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recent.slice(0, 20).map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-muted-foreground font-mono text-[11px]">
                        {new Date(r.ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </TableCell>
                      <TableCell>
                        <span className="font-mono">{r.task}</span> <span className="text-muted-foreground">{r.prompt_version}</span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          tone={!r.ok ? "error" : r.stop_reason === "refusal" ? "warn" : "pass"}
                          label={!r.ok ? "Error" : r.stop_reason === "refusal" ? "Refusal" : r.fallback ? "OK (fallback)" : "OK"}
                        />
                      </TableCell>
                      <TableCell className="tabular text-right">
                        {compactNumber(r.input_tokens)} / {compactNumber(r.cache_read_tokens)} / {compactNumber(r.output_tokens)}
                      </TableCell>
                      <TableCell className="tabular text-right">{ms(r.latency_ms)}</TableCell>
                      <TableCell className="tabular text-right">{usd(r.cost_usd)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
