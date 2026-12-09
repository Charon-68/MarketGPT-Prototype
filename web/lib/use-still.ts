"use client";

import { useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";

const noop = () => () => {};
const hasStaticParam = () => new URLSearchParams(window.location.search).has("static");

/**
 * True when motion must not run: the OS asks for reduced motion, or the URL has `?static`
 * (screenshots and demos). MotionConfig already covers Motion animations; this covers what it
 * can't: scroll-linked transforms, pointer tilt and hand-rolled effects. It is false on the
 * server and becomes true right after hydration, so effects must render something sensible
 * (never hidden) before it settles.
 */
export function useStill() {
  const reduced = useReducedMotion();
  const staticParam = useSyncExternalStore(noop, hasStaticParam, () => false);
  return !!reduced || staticParam;
}

/** The same check outside React (event handlers, imperative effects). */
export function isStill() {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches || hasStaticParam();
}
