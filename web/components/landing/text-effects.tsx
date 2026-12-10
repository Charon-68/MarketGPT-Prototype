"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { EASE } from "@/lib/motion";
import { useStill } from "@/lib/use-still";
import { cn } from "@/lib/utils";

/*
 * The landing's text effects (DESIGN.md "Craft pass"). Each plays once and has one job.
 * Screen readers get the whole sentence once from an sr-only span; the animated pieces are
 * aria-hidden. (aria-label is ignored on a plain paragraph, so it can't carry the sentence.)
 */

const HOLD_MS = 1800;
const ROLL = { duration: 0.35, ease: EASE.inOut };

/**
 * "Ask about spend.": the last word rolls through what the copilot can answer, once, then rests
 * on the first word again. The slot "animates its width" as a transform: its layout box never
 * changes (a clip-path crops it top and bottom only), and the line re-centres with translateX
 * as each word comes in. Same look as a width animation, but nothing reflows, so CLS stays 0.
 */
export function RotatingWord({ prefix, words, className }: { prefix: string; words: string[]; className?: string }) {
  const still = useStill();
  // One full cycle: every word once, back to the first, then stop.
  const seq = [...words.map((_, i) => i), 0];
  const [step, setStep] = useState(0);
  const [widths, setWidths] = useState<number[] | null>(null);
  const measure = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    let live = true;
    // Measure once the brand font has loaded, or the widths are for the fallback font.
    document.fonts.ready.then(() => {
      if (live) setWidths(measure.current.map((el) => el?.getBoundingClientRect().width ?? 0));
    });
    return () => {
      live = false;
    };
  }, []);

  const last = seq.length - 1;
  useEffect(() => {
    if (still || !widths || step >= last) return;
    const t = setTimeout(() => setStep((s) => s + 1), HOLD_MS);
    return () => clearTimeout(t);
  }, [still, widths, step, last]);

  const i = still ? 0 : seq[step];
  const word = `${words[i]}.`;
  const shift = widths ? -(widths[i] - widths[0]) / 2 : 0;
  const sentence = `${prefix} ${words.slice(0, -1).join(", ")} or ${words.at(-1)}.`;

  return (
    <p className={className} aria-live="off">
      <span className="sr-only">{sentence}</span>
      <motion.span aria-hidden className="inline-block" initial={false} animate={{ x: shift }} transition={ROLL}>
        {prefix}{" "}
        <span className="relative inline-block align-bottom whitespace-nowrap [clip-path:inset(0_-100vw)]">
          {/* in flow, always the first word: the slot's layout box never changes */}
          <span className="invisible font-medium">{words[0]}.</span>
          <AnimatePresence initial={false}>
            <motion.span
              key={word}
              className="text-foreground absolute top-0 left-0 font-medium"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "-100%" }}
              transition={ROLL}
            >
              {word}
            </motion.span>
          </AnimatePresence>
          {/* measuring row, never painted */}
          {words.map((w, k) => (
            <span
              key={w}
              ref={(el) => {
                measure.current[k] = el;
              }}
              className="invisible absolute top-0 left-0 font-medium"
            >
              {w}.
            </span>
          ))}
        </span>
      </motion.span>
    </p>
  );
}

/**
 * Strike and replace: the Monday routine gets crossed out and steps back; one verified answer
 * rises into its place. Plays once when scrolled into view.
 */
export function StrikeReplace({
  before,
  after,
  srText,
  className,
}: {
  before: string;
  after: string;
  /** What a screen reader hears, once, instead of the two animated lines. */
  srText: string;
  className?: string;
}) {
  const still = useStill();
  const t = (delay: number, duration: number, ease: readonly number[] = EASE.out) =>
    still ? { duration: 0 } : { delay, duration, ease: ease as [number, number, number, number] };
  return (
    <motion.div
      className={cn("relative", className)}
      initial="from"
      whileInView="to"
      // Still frames (reduced motion, ?static) show the end state even if it is never scrolled to.
      animate={still ? "to" : undefined}
      viewport={{ once: true, margin: "-80px" }}
    >
      <span className="sr-only">{srText}</span>
      <div aria-hidden className="flex flex-col items-start gap-2">
        <motion.span
          className="text-muted-foreground relative origin-left text-base sm:text-lg"
          variants={{ from: { y: 36, scale: 1.25, opacity: 1 }, to: { y: 0, scale: 1, opacity: 0.45 } }}
          transition={t(0.45, 0.45, EASE.inOut)}
        >
          {before}
          <motion.span
            className="absolute inset-x-[-0.15em] top-[55%] h-[3px] origin-left -rotate-1 rounded-full bg-[var(--brand-accent)]"
            variants={{ from: { scaleX: 0 }, to: { scaleX: 1 } }}
            transition={t(0, 0.35)}
          />
        </motion.span>
        <motion.span
          className="text-2xl font-semibold tracking-tight text-[var(--brand-accent)] sm:text-3xl"
          variants={{
            from: { opacity: 0, y: 10, filter: "blur(10px)" },
            to: { opacity: 1, y: 0, filter: "blur(0px)" },
          }}
          transition={t(0.55, 0.45)}
        >
          {after}
        </motion.span>
      </div>
    </motion.div>
  );
}

/**
 * One large statement whose words ink in as it crosses the viewport (CSS scroll-driven
 * animation, `.ink-reveal` in globals.css). No JS timeline: browsers without
 * `animation-timeline: view()` simply show it at full ink.
 */
export function InkStatement({ text, className }: { text: string; className?: string }) {
  const words = text.split(" ");
  return (
    <p className={cn("ink-reveal", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.map((w, i) => (
          <span key={i} className="ink-word" style={{ "--i": i } as React.CSSProperties}>
            {w}
            {i < words.length - 1 ? " " : ""}
          </span>
        ))}
      </span>
    </p>
  );
}
