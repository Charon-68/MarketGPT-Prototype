"use client";

import { ArrowRight, FilePlus2 } from "lucide-react";

import { ScopedLink } from "@/components/app/scoped-link";
import { Button } from "@/components/ui/button";
import { useScope } from "@/hooks/use-scope";
import { addToReport, useReportAdditions } from "@/lib/report-additions";

import type { CopilotAnswer } from "./types";

/**
 * Carries a verified answer into this client's weekly report. Only verified answers qualify:
 * a flagged answer never reaches a client. Once added, the button becomes a link to the report,
 * the sidebar's Report item pops once (change blindness), and a live region says what happened.
 */
export function AddToReport({ a, id, question }: { a: CopilotAnswer; id: string; question: string }) {
  const { client } = useScope();
  const added = useReportAdditions(client).some((x) => x.id === id);
  if (a.verification.status !== "verified") return null;
  return (
    <>
      {added ? (
        <Button variant="ghost" size="xs" className="text-muted-foreground h-6" asChild>
          <ScopedLink href="/workspace/reports#from-copilot">
            In this week&apos;s report <ArrowRight aria-hidden />
          </ScopedLink>
        </Button>
      ) : (
        <Button
          variant="outline"
          size="xs"
          className="h-6"
          onClick={() =>
            addToReport(client, {
              id,
              question,
              markdown: a.answer_markdown || a.answer,
              facts: a.facts,
              checked: a.verification.checked,
              addedAt: Date.now(),
            })
          }
        >
          <FilePlus2 aria-hidden /> Add to report
        </Button>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {added ? "Added to this week's report." : ""}
      </span>
    </>
  );
}
