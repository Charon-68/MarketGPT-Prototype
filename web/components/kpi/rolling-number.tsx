"use client";

import { useEffect, useState } from "react";

import { useStill } from "@/lib/use-still";
import { cn } from "@/lib/utils";

const DIGITS = "0123456789";
const ROLL_MS = 300; // --dur-roll
const STAGGER_MS = 20; // --stagger-roll

type Column = { key: string; char: string; digit: boolean; delay: number | null };

/**
 * An odometer for an already-formatted value ("₹42.2L", "3.34x", "1,418"). Only the digit
 * columns that changed roll, right to left; every other character swaps instantly. Our
 * formats (lakh/crore, "x" ratios) aren't standard locales, so this works on the string and
 * never computes anything. Nothing rolls on first render: only when the value changes after
 * mount (a client or date-range switch).
 */
export function RollingNumber({ value, className }: { value: string; className?: string }) {
  const still = useStill();
  // The value we are rolling from. Set during render when the value changes (no effect lag).
  const [shown, setShown] = useState(value);
  const [from, setFrom] = useState(value);
  const [rolling, setRolling] = useState(false);
  if (value !== shown) {
    setFrom(shown);
    setShown(value);
    setRolling(!still);
  }

  // will-change only while the columns move.
  useEffect(() => {
    if (!rolling) return;
    const t = setTimeout(() => setRolling(false), ROLL_MS + STAGGER_MS * value.length + 50);
    return () => clearTimeout(t);
  }, [rolling, value]);

  // Columns are keyed by their position from the right, so "₹9.9L" → "₹10.1L" keeps the
  // digits it shares in place and only adds a column on the left.
  const chars = [...value];
  const prev = [...from];
  const columns: Column[] = chars.map((char, i) => {
    const fromRight = chars.length - 1 - i;
    const before = prev[prev.length - 1 - fromRight];
    const digit = DIGITS.includes(char);
    const changed = digit && before !== undefined && DIGITS.includes(before) && before !== char;
    return { key: `${digit ? "d" : "c"}${fromRight}`, char, digit, delay: changed ? 0 : null };
  });
  // Stagger right to left among the columns that actually change.
  let order = 0;
  for (let i = columns.length - 1; i >= 0; i--) if (columns[i].delay !== null) columns[i].delay = order++ * STAGGER_MS;

  return (
    <span className={cn("tabular inline-flex", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden className="inline-flex select-none">
        {columns.map((c) =>
          c.digit ? (
            <span key={c.key} className="relative inline-block overflow-hidden align-top">
              <span className="invisible">{c.char}</span>
              {/* The 0–9 strip is CSS generated content (.roll-strip), so it is never copied or read. */}
              <span
                className="roll-strip absolute inset-x-0 top-0"
                style={{
                  transform: `translateY(-${DIGITS.indexOf(c.char) * 10}%)`,
                  transition: rolling && c.delay !== null ? `transform var(--dur-roll) var(--ease-out) ${c.delay}ms` : "none",
                  willChange: rolling && c.delay !== null ? "transform" : undefined,
                }}
              />
            </span>
          ) : (
            <span key={c.key} className="inline-block align-top whitespace-pre">
              {c.char}
            </span>
          ),
        )}
      </span>
    </span>
  );
}
