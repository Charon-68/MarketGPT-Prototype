"use client";

import { Check, ChevronRight, Copy } from "lucide-react";
import { useState } from "react";
import ReactMarkdown from "react-markdown";

import { SectionTitle } from "@/components/app/page-header";
import { StatusBadge } from "@/components/dq/status";
import type { PromptsResponse } from "@/components/evals/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const TASK_HINT: Record<string, string> = {
  copilot: "Answers questions with tools; numbers only via fact placeholders",
  report: "Writes the weekly client report from a fact pack",
  anomaly_explain: "Explains detected anomalies and their drivers",
  advisor_rationale: "One-paragraph rationale for a budget move",
  column_mapping: "Suggests mappings for unplaced CSV columns",
};

export function PromptLibrary({ data, isLoading }: { data?: PromptsResponse; isLoading: boolean }) {
  if (isLoading || !data) return <Skeleton className="h-96 rounded-xl" />;
  const tasks = [...new Set(data.prompts.map((p) => p.task))].sort((a, b) => Object.keys(TASK_HINT).indexOf(a) - Object.keys(TASK_HINT).indexOf(b));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-3">
        {tasks.map((t) => {
          const versions = data.prompts.filter((p) => p.task === t).sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
          return (
            <Card key={t} className="gap-0 py-0">
              <CardContent className="px-0">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-2.5">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-medium">{t}</div>
                    <div className="text-muted-foreground text-xs">{TASK_HINT[t] ?? ""}</div>
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {versions.length} version{versions.length === 1 ? "" : "s"} · active <span className="text-foreground font-mono">{data.active[t] ?? "–"}</span>
                  </div>
                </div>
                <div className="border-t">
                  {versions.map((v) => (
                    <PromptVersion key={v.version} version={v.version} active={v.active} text={v.text} />
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <Card className="h-fit gap-0 py-4 lg:sticky lg:top-20">
        <CardContent className="px-4">
          <SectionTitle hint="Every version bump records the eval failure that motivated it and the score delta.">Changelog</SectionTitle>
          <div className="text-muted-foreground space-y-2 text-xs leading-relaxed [&_code]:font-mono [&_h1]:hidden [&_h2]:text-foreground [&_h2]:mt-3 [&_h2]:font-mono [&_h2]:text-xs [&_h2]:font-semibold [&_li]:ml-4 [&_li]:list-disc">
            <ReactMarkdown>{data.changelog}</ReactMarkdown>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function PromptVersion({ version, active, text }: { version: string; active: boolean; text: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const lines = text.split("\n").length;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button className="hover:bg-muted/40 flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors">
          <ChevronRight className={cn("text-muted-foreground size-4 transition-transform", open && "rotate-90")} />
          <span className="font-mono text-sm">{version}</span>
          {active ? <StatusBadge tone="pass" label="Active" /> : <span className="text-muted-foreground text-[11px]">inactive</span>}
          <span className="text-muted-foreground ml-auto text-[11px]">
            {lines} lines · {text.length.toLocaleString("en-US")} chars
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="group relative mx-4 mb-4">
          <Button
            variant="ghost"
            size="icon-xs"
            className="absolute top-2 right-2 opacity-0 transition-opacity group-hover:opacity-100"
            aria-label="Copy prompt"
            onClick={() => {
              navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
          <pre className="bg-muted/40 max-h-[420px] overflow-auto rounded-lg border p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap">{text}</pre>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
