"use client";

import { useCallback, useEffect, useState, type Ref } from "react";

import { acquireLens, refractionSupported, releaseLens, type LensSpec } from "@/components/glass/refraction";

type Opts = Omit<LensSpec, "width" | "height" | "radius"> & { enabled?: boolean };

/**
 * Give an element a refracting rim sized to it (Chromium + fine pointer only; frosted
 * elsewhere). Writes `--glass-refract` on the element, which `glass-float` and
 * `glass-refract-hover` read. The radius is the element's computed border-radius.
 */
export function useRefraction(el: HTMLElement | null, opts: Opts = {}) {
  const { enabled = true, bevel, strength, blur } = opts;
  useEffect(() => {
    if (!el || !enabled || !refractionSupported()) return;
    // Touch screens keep the frosted look: refraction is a pointer-era detail and costs GPU.
    if (!window.matchMedia("(pointer: fine)").matches) return;
    let key: string | null = null;
    let frame = 0;
    const apply = () => {
      frame = 0;
      // offsetWidth/Height ignore transforms (an open/close zoom would otherwise skew the map).
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (width < 8 || height < 8) return;
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      const next = acquireLens({ width, height, radius, bevel, strength, blur });
      if (key) releaseLens(key);
      key = next?.key ?? null;
      if (next) el.style.setProperty("--glass-refract", next.value);
      else el.style.removeProperty("--glass-refract");
    };
    const ro = new ResizeObserver(() => {
      if (!frame) frame = requestAnimationFrame(apply);
    });
    ro.observe(el);
    apply();
    return () => {
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
      if (key) releaseLens(key);
      el.style.removeProperty("--glass-refract");
    };
  }, [el, enabled, bevel, strength, blur]);
}

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

/**
 * Returns a callback ref that gives its element a refracting rim and still forwards to
 * `forwarded` (for shadcn components that spread a caller's `ref`).
 */
export function useLens<T extends HTMLElement>(forwarded?: Ref<T>, opts?: Opts) {
  const [node, setNode] = useState<T | null>(null);
  useRefraction(node, opts);
  return useCallback(
    (el: T | null) => {
      setNode(el);
      setRef(forwarded, el);
    },
    [forwarded],
  );
}
