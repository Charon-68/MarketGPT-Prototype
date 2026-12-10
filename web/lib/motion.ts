// Spring presets (DESIGN.md). The same physics as the CSS --ease-* linear() curves:
// stiffness = omega², damping = 2·zeta·omega, mass 1.
export const SPRING = {
  /** Press, hover, toggles: critically damped, ~230ms. */
  snap: { type: "spring", stiffness: 1156, damping: 68, mass: 1 },
  /** Panels, popovers, ⌘K: critically damped, ~385ms. */
  glide: { type: "spring", stiffness: 400, damping: 40, mass: 1 },
  /** Moving lenses (tab indicator, switch knob, slider thumb): ~12% overshoot, like a drop. */
  lens: { type: "spring", stiffness: 576, damping: 26.4, mass: 1 },
  /** Page entrance. */
  settle: { type: "spring", stiffness: 170, damping: 26, mass: 1 },
} as const;

/** Cubic-bezier easings for tweens and scroll-linked poses (mirrors the --ease-out/--ease-in-out tokens). */
export const EASE = {
  /** Entrances and things that arrive. */
  out: [0.22, 1, 0.36, 1],
  /** Pose-to-pose scroll interpolation: slow start, slow finish, never linear. */
  inOut: [0.65, 0, 0.35, 1],
} as const;

/** Things leaving: accelerate away (mirrors --ease-in). Exits run at a third to a half of the entrance. */
export const EASE_IN = [0.7, 0, 0.84, 0] as const;

/** Durations in seconds for Motion tweens (the CSS side uses --dur-*). The workspace stays at or under 0.3s. */
export const DUR = {
  /** Popover-scale entrances, step changes. */
  quick: 0.18,
  /** Landing wordmark letters (each); 9 letters × 20ms stagger + this ≈ 500ms total. */
  letter: 0.32,
} as const;

/** Workspace springs never run past 300ms of perceptible motion; the landing may use `settle`. */
export const STAGGER = { letter: 0.02 } as const;
