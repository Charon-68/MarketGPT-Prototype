"use client";

import { useEffect, useState } from "react";

import { isStill } from "@/lib/use-still";

const SYMBOLS = "!<>-_/[]{}=+*^?#%&01";
/** text-animations §3: slots appear 30ms apart, symbols swap every 45ms, letters lock 85ms apart. */
const APPEAR_MS = 30;
const SWAP_MS = 45;
const LOCK_START_MS = 260;
const LOCK_MS = 85;

// A decode plays once per fact per page load: revisiting the copilot shows the settled value.
const played = new Set<string>();

/**
 * Decodes `text` (the SQL value, already formatted by the API) letter by letter, then stays
 * put. Purely cosmetic: the final string is exactly `text`, and assistive tech only ever gets
 * `text`. Each slot keeps the real character's width (it is laid out invisibly underneath the
 * symbol), so nothing beside the chip moves while it decodes.
 */
export function ScrambleText({ text, playKey }: { text: string; playKey: string }) {
  const [start] = useState(() => (played.has(playKey) || isStill() ? null : performance.now()));
  const [now, setNow] = useState(() => performance.now());
  const chars = [...text];
  const total = LOCK_START_MS + chars.length * LOCK_MS + 240;
  const done = start === null || now - start >= total;

  useEffect(() => {
    if (start === null) return;
    played.add(playKey);
    let raf = 0;
    const tick = () => {
      const t = performance.now();
      setNow(t);
      if (t - start < total) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, playKey, total]);

  if (done) return <>{text}</>;

  const t = now - start!;
  const swap = Math.floor(t / SWAP_MS);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="select-none">
        {chars.map((c, i) => {
          if (c === " ") return " ";
          const lockAt = LOCK_START_MS + i * LOCK_MS;
          if (t >= lockAt)
            return (
              <span key={i} className="scramble-lock">
                {c}
              </span>
            );
          const shown = t >= i * APPEAR_MS;
          const sym = SYMBOLS[(swap * 7 + i * 13) % SYMBOLS.length];
          return (
            <span key={i} className="relative inline-block">
              <span className="invisible">{c}</span>
              {shown && (
                <span className="text-muted-foreground absolute inset-0 text-center font-mono font-normal">{sym}</span>
              )}
            </span>
          );
        })}
      </span>
    </>
  );
}
