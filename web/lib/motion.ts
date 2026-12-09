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
