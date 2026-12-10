"use client";

import { AlertCircle, Loader2, RotateCw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useDelayedBusy } from "@/hooks/use-delayed-busy";

/**
 * One error card for every view: what happened in plain words, the technical message in muted
 * text, and a retry that calls the query's refetch. The button is disabled with "Retrying…"
 * while the refetch runs, so a double click can't queue two.
 */
export function ErrorState({
  what,
  error,
  onRetry,
  className,
}: {
  /** What failed to load, as a noun phrase: "The overview", "Alerts". */
  what: string;
  error: unknown;
  onRetry: () => Promise<unknown>;
  className?: string;
}) {
  const [retrying, setRetrying] = useState(false);
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");

  const spin = useDelayedBusy(retrying);

  async function retry() {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <Card
      role="alert"
      className={cn("mb-6 flex-row flex-wrap items-start gap-3 border-[var(--critical)]/40 p-4 text-sm sm:items-center", className)}
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-[var(--critical)] sm:mt-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{what} didn&apos;t load.</p>
        <p className="text-muted-foreground mt-0.5">
          The API may be waking up or unreachable. Your client and date range are kept, so trying again is safe.
        </p>
        <p className="text-muted-foreground mt-1 font-mono text-xs break-words">{message}</p>
      </div>
      <Button variant="outline" size="sm" onClick={retry} disabled={retrying} className="shrink-0">
        {spin ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <RotateCw aria-hidden />}
        {retrying ? "Retrying…" : "Try again"}
      </Button>
    </Card>
  );
}
