"use client";

import { useTheme } from "next-themes";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

/**
 * Pitch-black space behind the dark theme (DESIGN.md): two depth layers that drift slowly and
 * shift with scroll, a soft twinkle, and a cursor tracer (stars near the pointer brighten and
 * lean away on a spring, and a short trail of dust fades behind it).
 *
 * Canvas 2D: a few hundred dots is far below what needs WebGL. The loop starts after first
 * paint (so it never competes with LCP), stops while the tab is hidden, thins itself if frames
 * run long, and draws one still frame under reduced motion or ?static.
 */

type Star = {
  x: number; // 0..1 of the field
  y: number;
  r: number;
  a: number; // base alpha
  depth: 0 | 1; // 0 far, 1 near
  period: number; // twinkle, s
  phase: number;
  tint: 0 | 1 | 2;
  ox: number; // tracer offset, px, on a spring
  oy: number;
  vx: number;
  vy: number;
  glow: number; // tracer brightening 0..1
};

type Dust = { x: number; y: number; vx: number; vy: number; born: number; r: number };

const TINTS = ["oklch(0.97 0.01 250)", "oklch(0.93 0.04 250)", "oklch(0.95 0.035 75)"];
const DRIFT = [1.4, 3.2]; // px/s per layer
const PARALLAX = [0.015, 0.045]; // of scrollY per layer
const TRACE_RADIUS = 120;
const DUST_LIFE = 750; // ms
const MAX_DUST = 70;

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeStars(w: number, h: number, mobile: boolean): Star[] {
  const density = mobile ? 16000 : 4000; // px² per star
  const count = Math.min(900, Math.round((w * h) / density));
  const rand = seeded(42); // the same sky on every load
  return Array.from({ length: count }, () => {
    const near = rand() < 0.38;
    return {
      x: rand(),
      y: rand(),
      r: near ? 0.75 + rand() * 0.75 : 0.35 + rand() * 0.5,
      a: near ? 0.45 + rand() * 0.45 : 0.22 + rand() * 0.35,
      depth: near ? 1 : 0,
      period: 3 + rand() * 4,
      phase: rand() * Math.PI * 2,
      tint: (rand() < 0.75 ? 0 : rand() < 0.6 ? 1 : 2) as 0 | 1 | 2,
      ox: 0,
      oy: 0,
      vx: 0,
      vy: 0,
      glow: 0,
    };
  });
}

const noop = () => () => {};

export function Starfield() {
  const { resolvedTheme } = useTheme();
  const pathname = usePathname();
  // True only after hydration (the server can't know the theme), without a setState-in-effect.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  // The print view stays plain; light mode is "paper" with no sky.
  const show = mounted && resolvedTheme === "dark" && !pathname.startsWith("/report/");
  // Stay mounted briefly after `show` turns off so the canvas can fade out with the theme
  // (state derived during render, React's pattern for "remember the previous render").
  const [rendered, setRendered] = useState(false);
  if (show && !rendered) setRendered(true);
  if (!rendered) return null;
  return <Sky leaving={!show} onGone={() => setRendered(false)} />;
}

/** Matches --dur-fade in globals.css. */
const FADE_MS = 280;

function Sky({ leaving, onGone }: { leaving: boolean; onGone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  // Unmount once the fade-out has played (at once when motion is off: the CSS skips it).
  useEffect(() => {
    if (!leaving) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("static-motion");
    const t = window.setTimeout(onGone, still ? 0 : FADE_MS + 40);
    return () => window.clearTimeout(t);
  }, [leaving, onGone]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const still = () => reduce.matches || new URLSearchParams(window.location.search).has("static");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let stars: Star[] = [];
    const dust: Dust[] = [];
    let pointer: { x: number; y: number; t: number } | null = null;
    let raf = 0;
    let last = performance.now();
    let slow = 0; // consecutive long frames
    let thinned = 0;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const mobile = !finePointer || w < 768;
      stars = makeStars(w, h, mobile);
      for (let i = 0; i < thinned; i++) stars = stars.filter((_, j) => j % 2 === 0);
    };

    const draw = (now: number, dt: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const t = now / 1000;
      const scroll = window.scrollY;
      const animate = !still();
      const p = pointer && now - pointer.t < 1600 ? pointer : null;

      for (const s of stars) {
        const drift = animate ? t * DRIFT[s.depth] : 0;
        let x = (((s.x * w - drift * 0.6) % w) + w) % w;
        let y = (((s.y * h + drift * 0.25 - scroll * PARALLAX[s.depth]) % h) + h) % h;

        // Tracer: lean away from the pointer and brighten, on a spring back to rest.
        let tx = 0;
        let ty = 0;
        let glowTarget = 0;
        if (p && animate) {
          const dx = x - p.x;
          const dy = y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < TRACE_RADIUS && d > 0.01) {
            const k = 1 - d / TRACE_RADIUS;
            const push = (s.depth ? 4 : 2) * k * k;
            tx = (dx / d) * push;
            ty = (dy / d) * push;
            glowTarget = k;
          }
        }
        if (animate) {
          const step = Math.min(dt, 0.032);
          s.vx += ((tx - s.ox) * 140 - s.vx * 16) * step;
          s.vy += ((ty - s.oy) * 140 - s.vy * 16) * step;
          s.ox += s.vx * step;
          s.oy += s.vy * step;
          s.glow += (glowTarget - s.glow) * Math.min(1, step * (glowTarget > s.glow ? 14 : 3));
        }
        x += s.ox;
        y += s.oy;

        const twinkle = animate ? 1 + 0.25 * Math.sin((t * Math.PI * 2) / s.period + s.phase) : 1;
        const alpha = Math.min(1, s.a * twinkle + s.glow * 0.55);
        const r = s.r * (1 + s.glow * 0.6);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = TINTS[s.tint];
        if (r < 0.7) {
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        } else {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Dust trail behind the pointer.
      if (dust.length) {
        ctx.fillStyle = TINTS[1];
        for (let i = dust.length - 1; i >= 0; i--) {
          const d = dust[i];
          const age = (now - d.born) / DUST_LIFE;
          if (age >= 1) {
            dust.splice(i, 1);
            continue;
          }
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          ctx.globalAlpha = 0.55 * (1 - age) * (1 - age);
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r * (1 - age * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const t0 = performance.now();
      draw(now, dt);
      // Governor: if drawing itself is slow, halve the sky (at most twice).
      if (performance.now() - t0 > 8) slow++;
      else slow = Math.max(0, slow - 1);
      if (slow > 30 && thinned < 2) {
        thinned++;
        slow = 0;
        stars = stars.filter((_, j) => j % 2 === 0);
      }
      if (!document.hidden && !still()) raf = requestAnimationFrame(tick);
    };

    const start = () => {
      if (!raf && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const redraw = () => draw(performance.now(), 0);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const now = performance.now();
      if (pointer && !still()) {
        const dx = e.clientX - pointer.x;
        const dy = e.clientY - pointer.y;
        const dist = Math.hypot(dx, dy);
        const n = Math.min(4, Math.floor(dist / 16));
        for (let i = 0; i < n && dust.length < MAX_DUST; i++) {
          const f = (i + Math.random()) / Math.max(1, n);
          dust.push({
            x: pointer.x + dx * f + (Math.random() - 0.5) * 6,
            y: pointer.y + dy * f + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 14,
            vy: (Math.random() - 0.5) * 14 - 4,
            born: now,
            r: 0.5 + Math.random() * 0.8,
          });
        }
      }
      pointer = { x: e.clientX, y: e.clientY, t: now };
    };
    const onLeave = () => {
      pointer = null;
    };
    const onVisibility = () => (document.hidden ? stop() : still() ? redraw() : start());
    const onMotionPref = () => (still() ? (stop(), redraw()) : start());
    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resize();
        if (still()) redraw();
      }, 120);
    };
    const onScroll = () => {
      if (still()) return;
      start();
    };

    resize();
    redraw();
    // Begin moving once the page is idle, after the first paint.
    const hasIdle = typeof window.requestIdleCallback === "function"; // Safari < 18 lacks it
    const begin = () => {
      if (!still()) start();
    };
    const idleId = hasIdle ? window.requestIdleCallback(begin, { timeout: 1200 }) : window.setTimeout(begin, 300);

    if (finePointer) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
    }
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    reduce.addEventListener("change", onMotionPref);

    return () => {
      stop();
      if (hasIdle) window.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
      window.clearTimeout(resizeTimer);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      reduce.removeEventListener("change", onMotionPref);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn(
        "starfield pointer-events-none fixed inset-0 -z-10 h-screen w-screen",
        leaving ? "animate-[starfield-out_var(--dur-fade)_var(--ease-out)_forwards]" : "animate-[starfield-in_var(--dur-fade)_var(--ease-out)]",
      )}
    />
  );
}
