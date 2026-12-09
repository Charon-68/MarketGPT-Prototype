"use client";

import { CircleDashed, ShieldAlert, ShieldCheck } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

import type { Verification } from "./types";

const META = {
  verified: {
    icon: ShieldCheck,
    label: "Verified",
    className: "border-[var(--good)]/30 bg-[color-mix(in_oklch,var(--good)_10%,transparent)] text-[var(--good-text)]",
  },
  flagged: {
    icon: ShieldAlert,
    label: "Flagged",
    className: "border-[var(--warning)]/40 bg-[color-mix(in_oklch,var(--warning)_12%,transparent)] text-foreground",
  },
  no_numbers: {
    icon: CircleDashed,
    label: "No numbers",
    className: "border-border bg-muted/50 text-muted-foreground",
  },
} as const;

/** The independent verifier's verdict (api/app/ai/verifier.py), with the details on click. */
/** `celebrate`: a just-finished answer; a verified one gets a single light sweep. */
export function VerificationBadge({ v, celebrate = false }: { v: Verification; celebrate?: boolean }) {
  const m = META[v.status] ?? META.no_numbers;
  const Icon = m.icon;
  const detail =
    v.status === "verified"
      ? `${v.matched}/${v.checked} numbers matched SQL`
      : v.status === "flagged"
        ? `${v.unmatched.length + v.unknown_fact_ids.length} unmatched`
        : "nothing to check";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "focus-visible:ring-ring/50 inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-xs font-medium outline-none focus-visible:ring-2",
            m.className,
            celebrate && v.status === "verified" && "verified-sweep",
          )}
          aria-label={`Verification: ${m.label}, ${detail}. Show details`}
        >
          <Icon className={cn("size-3.5", v.status === "flagged" && "text-[var(--warning)]")} aria-hidden />
          {m.label}
          <span className="text-muted-foreground font-normal">· {detail}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] text-xs">
        <div className="mb-1 text-sm font-medium">Independent number check</div>
        <p className="text-muted-foreground leading-relaxed">
          After the answer is written, every numeral in the prose is extracted with a regex and must match a value
          a tool returned this turn (within 0.5% or display rounding). This checks provenance, not judgement.
        </p>
        {v.status === "flagged" && (
          <div className="mt-3 space-y-1.5">
            {v.unmatched.length > 0 && (
              <div>
                <div className="font-medium">Numbers not found in any query result</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {v.unmatched.map((u, i) => (
                    <code key={i} className="rounded border border-[var(--warning)]/40 px-1.5 py-0.5 font-mono">
                      {u}
                    </code>
                  ))}
                </div>
              </div>
            )}
            {v.unknown_fact_ids.length > 0 && (
              <div>
                <div className="font-medium">References to facts no tool returned</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {v.unknown_fact_ids.map((u) => (
                    <code key={u} className="rounded border px-1.5 py-0.5 font-mono">
                      {u}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {v.exempt_rules.length > 0 && (
          <details className="mt-3">
            <summary className="text-muted-foreground cursor-pointer select-none">Exempt from the check</summary>
            <ul className="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-4">
              {v.exempt_rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </details>
        )}
      </PopoverContent>
    </Popover>
  );
}
