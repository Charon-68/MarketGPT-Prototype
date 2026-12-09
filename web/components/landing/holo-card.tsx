"use client";

import { Bot, CircleCheck } from "lucide-react";
import { motion, useMotionTemplate, useMotionValue, useSpring } from "motion/react";

import { SPRING } from "@/lib/motion";
import { useStill } from "@/lib/use-still";

/** The tilt never passes this, in degrees, so the card reads as a physical object, not a toy. */
const MAX_TILT = 6;

const finePointer = (e: React.PointerEvent) =>
  (e.pointerType === "mouse" || e.pointerType === "pen") && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/**
 * The one "holographic" object in the product, and it lives on the landing page only: a
 * showcase of a verified copilot answer. The pointer tilts it a few degrees in perspective,
 * a soft sheen in brand tones slides across, and a glare follows the pointer; on release it
 * springs back flat. The technique is inspired by simeydotme/pokemon-cards-css (credited in
 * DESIGN.md); none of that project's code or assets are used. Never used on workspace data.
 */
export function HoloCard() {
  const still = useStill();
  const rotateX = useSpring(0, SPRING.settle);
  const rotateY = useSpring(0, SPRING.settle);
  const lit = useSpring(0, SPRING.settle);
  const px = useMotionValue(50);
  const py = useMotionValue(30);
  const glare = useMotionTemplate`radial-gradient(380px circle at ${px}% ${py}%, oklch(1 0 0 / 0.14), transparent 60%)`;
  const sheenPos = useMotionTemplate`${px}% ${py}%`;

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (still || !finePointer(e)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    rotateY.set((x - 0.5) * 2 * MAX_TILT);
    rotateX.set(-(y - 0.5) * 2 * MAX_TILT);
    px.set(x * 100);
    py.set(y * 100);
    lit.set(1);
  };
  const onLeave = () => {
    rotateX.set(0);
    rotateY.set(0);
    lit.set(0);
  };

  return (
    <motion.figure
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      style={still ? undefined : { rotateX, rotateY, transformPerspective: 900 }}
      className="bg-card relative mx-auto w-full max-w-xl overflow-hidden rounded-2xl border p-5 text-left shadow-2xl shadow-black/30 sm:p-6"
    >
      {/* sheen: brand tones only, no rainbow foil */}
      <motion.div
        aria-hidden
        style={{ opacity: lit, backgroundPosition: sheenPos }}
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_30%,color-mix(in_oklch,var(--brand)_16%,transparent)_45%,color-mix(in_oklch,var(--brand-accent)_12%,transparent)_55%,transparent_70%)] bg-[length:250%_250%] mix-blend-screen"
      />
      <motion.div aria-hidden style={{ opacity: lit, background: glare }} className="pointer-events-none absolute inset-0" />

      <div className="relative">
        <div className="text-muted-foreground flex items-center gap-2 text-xs">
          <span className="flex size-6 items-center justify-center rounded-md bg-[color-mix(in_oklch,var(--brand)_18%,transparent)] text-[var(--brand)]">
            <Bot className="size-3.5" aria-hidden />
          </span>
          Copilot · Lumen Skincare
          <span className="ml-auto rounded-full border px-2 py-0.5 text-[10px]">Recorded answer</span>
        </div>
        <p className="mt-4 text-sm font-medium">Why did CPA spike on Meta last week?</p>
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
          Meta CPA rose <Fact>+22.0%</Fact>, from <Fact>₹450.92</Fact> to <Fact>₹550.07</Fact>, because conversion rate fell{" "}
          <Fact>−16.9%</Fact> while cost per click stayed flat at <Fact>+1.4%</Fact>.
        </p>
        <figcaption className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklch,var(--good)_14%,transparent)] px-2 py-0.5 font-medium text-[var(--good-text)]">
            <CircleCheck className="size-3.5" aria-hidden /> Verified · 13/13 numbers matched SQL
          </span>
          <span className="text-muted-foreground">In the workspace, each highlighted figure opens the SQL behind it.</span>
        </figcaption>
      </div>
    </motion.figure>
  );
}

function Fact({ children }: { children: React.ReactNode }) {
  return (
    <span className="tabular text-foreground rounded bg-[color-mix(in_oklch,var(--brand)_14%,transparent)] px-1 py-px font-medium">
      {children}
    </span>
  );
}
