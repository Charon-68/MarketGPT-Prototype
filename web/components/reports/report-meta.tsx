"use client";

import { Bot, CircleCheck, FileCode2, TriangleAlert } from "lucide-react";

import type { Report } from "@/components/reports/types";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Report-level verification badge: every rendered number checked against the warehouse. */
export function VerificationBadge({ v, className }: { v: Report["verification"]; className?: string }) {
  const ok = v.status === "verified";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", className)}
          style={{
            color: ok ? "var(--good-text)" : "var(--warning)",
            background: `color-mix(in oklch, ${ok ? "var(--good)" : "var(--warning)"} 14%, transparent)`,
          }}
        >
          {ok ? <CircleCheck className="size-3.5" aria-hidden /> : <TriangleAlert className="size-3.5" aria-hidden />}
          {ok ? "Verified" : "Flagged"} · {v.checked} number{v.checked === 1 ? "" : "s"} checked
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {ok
          ? "An independent verifier re-extracted every number in the prose and matched each one to a warehouse fact within 0.5%."
          : `${v.unmatched.length} number(s) did not match a warehouse fact. Treat flagged lines with care.`}
      </TooltipContent>
    </Tooltip>
  );
}

/** Honest label for who wrote the prose. */
export function ModeBadge({ report, className }: { report: Pick<Report, "mode" | "prompt_version" | "cached">; className?: string }) {
  const ai = report.mode === "ai";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
            ai ? "border-[color-mix(in_oklch,var(--brand)_40%,transparent)] text-[var(--brand)]" : "text-muted-foreground",
            className,
          )}
        >
          {ai ? <Bot className="size-3.5" aria-hidden /> : <FileCode2 className="size-3.5" aria-hidden />}
          {ai ? `AI-written · prompt ${report.prompt_version}` : "Template, no AI"}
          {report.cached ? " · cached" : ""}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {ai
          ? "The model chose the wording; it never wrote a digit. Every number is a fact placeholder filled from SQL results."
          : "No AI model is configured, so a deterministic template wrote this report. Every number is still bound to a warehouse fact."}
      </TooltipContent>
    </Tooltip>
  );
}
