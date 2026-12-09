"use client";

import { useEffect } from "react";

/**
 * One delegated pointer listener for the whole app: the `.glass-specular` element under the
 * pointer gets `--lx` / `--ly` (its light position), so the sheen follows the cursor without a
 * React render. At most one style write per frame. Touch input is ignored.
 */
export function GlassLight() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    let lit: HTMLElement | null = null;
    const paint = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      const target = e.target instanceof Element ? (e.target.closest(".glass-specular") as HTMLElement | null) : null;
      if (lit && lit !== target) {
        lit.style.removeProperty("--lx");
        lit.style.removeProperty("--ly");
      }
      lit = target;
      if (!target) return;
      const r = target.getBoundingClientRect();
      target.style.setProperty("--lx", `${e.clientX - r.left}px`);
      target.style.setProperty("--ly", `${e.clientY - r.top}px`);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      last = e;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
