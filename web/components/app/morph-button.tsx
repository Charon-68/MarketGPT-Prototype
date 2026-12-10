"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { useDelayedBusy } from "@/hooks/use-delayed-busy";
import { useStill } from "@/lib/use-still";
import { cn } from "@/lib/utils";

const DONE_MS = 1600;
// The whole button plus room for its focus ring; and a centred circle the button's height (h-7).
const FULL = "inset(-4px -4px round 0px)";
const CIRCLE = "inset(0px calc(50% - 0.875rem) round 999px)";

/**
 * Shape morphing (ui-principles §11) for a small outline button whose work can take a moment.
 * After 300ms of work it narrows into a circle around a spinner (clip-path, so nothing beside it
 * moves); when the work succeeds it springs back with a check drawn in, then returns to its idle
 * label. Work under 300ms skips the circle and goes straight to the check. Double submits are
 * blocked while busy, and the busy state is announced with aria-busy.
 */
export function MorphButton({
  icon,
  label,
  busyLabel,
  doneLabel,
  run,
  className,
  disabled,
}: {
  icon: React.ReactNode;
  label: React.ReactNode;
  busyLabel: string;
  doneLabel: string;
  /** The work. Resolve truthy for success (draws the check); falsy or a throw shows no check. */
  run: () => Promise<unknown>;
  className?: string;
  disabled?: boolean;
}) {
  const still = useStill();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const circle = useDelayedBusy(busy) && !still;

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), DONE_MS);
    return () => clearTimeout(t);
  }, [done]);

  const onClick = async () => {
    if (busy) return;
    setDone(false);
    setBusy(true);
    let ok = false;
    try {
      ok = !!(await run());
    } catch {
      ok = false;
    }
    setBusy(false);
    setDone(ok);
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      className={cn(
        "relative",
        circle && "bg-muted border-transparent dark:bg-muted",
        !still && "[transition-property:clip-path,color,background-color,border-color,box-shadow,scale]",
        className,
      )}
      style={{
        clipPath: circle ? CIRCLE : FULL,
        transitionDuration: still ? "0ms" : circle ? "200ms" : "var(--dur-snap)",
        transitionTimingFunction: circle ? "var(--ease-in-out)" : "var(--ease-lens)",
      }}
    >
      <span className={cn("inline-flex items-center gap-1", circle && "opacity-0")}>
        {done ? <DrawnCheck still={still} /> : icon}
        {busy ? busyLabel : done ? doneLabel : label}
      </span>
      {circle && (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
          <Loader2 className="animate-spin motion-reduce:animate-none" />
        </span>
      )}
    </Button>
  );
}

/** A check that draws itself in ~180ms (stroke-dashoffset), the secondary action to the spring back. */
function DrawnCheck({ still }: { still: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="text-[var(--good-text)]">
      <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} strokeDasharray={1} className={still ? undefined : "check-draw"} />
    </svg>
  );
}
