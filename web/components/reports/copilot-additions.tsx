"use client";

import { Bot, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";

import { AnswerMarkdown } from "@/components/copilot/answer-markdown";
import { FactMarkdown } from "@/components/reports/fact-markdown";
import type { Fact as ReportFact } from "@/components/reports/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { addToReport, removeFromReport, useReportAdditions } from "@/lib/report-additions";

/** Verified copilot answers the analyst added to this client's report (lib/report-additions). */
export function CopilotAdditions({ client }: { client: string }) {
  const items = useReportAdditions(client);
  if (!items.length) return null;
  return (
    <Card id="from-copilot" className="scroll-mt-20 gap-0 p-0">
      <div className="flex items-center gap-2 border-b px-5 py-3">
        <Bot className="text-brand size-4" aria-hidden />
        <h2 className="text-sm font-semibold">Added from the copilot</h2>
        <span className="text-muted-foreground text-xs">{items.length} verified answer{items.length === 1 ? "" : "s"}</span>
      </div>
      <ul className="divide-y">
        {items.map((it) => (
          <li key={it.id} className="flex gap-3 px-5 py-4">
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-muted-foreground text-xs">Asked: {it.question}</p>
              <AnswerMarkdown markdown={it.markdown} facts={it.facts} />
              <p className="inline-flex items-center gap-1 text-[11px] text-[var(--good-text)]">
                <ShieldCheck className="size-3" aria-hidden /> Verified · {it.checked} numbers matched SQL when it was asked
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove “${it.question}” from the report`}
              onClick={() => {
                removeFromReport(client, it.id);
                toast("Removed from the report", { action: { label: "Undo", onClick: () => addToReport(client, it) } });
              }}
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The same additions on paper: plain text, numbers in bold, no controls. */
export function PrintCopilotAdditions({ client, currency }: { client: string; currency: string }) {
  const items = useReportAdditions(client);
  if (!items.length) return null;
  return (
    <section className="avoid-break mt-6">
      <h2 className="mb-2 text-[11px] font-semibold tracking-wide text-[var(--muted-foreground)] uppercase">Added from the copilot</h2>
      <ul className="space-y-3">
        {items.map((it) => (
          <li key={it.id} className="text-[13px] leading-relaxed">
            <div className="text-[11px] text-[var(--muted-foreground)]">Asked: {it.question}</div>
            <FactMarkdown
              markdown={it.markdown}
              facts={it.facts as unknown as Record<string, ReportFact>}
              currency={currency}
              variant="plain"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
