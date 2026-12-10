---
name: ui-principles
description: Use when building or reviewing UI layouts, loading states, forms, drag and drop, menus, modals, toasts, progress, carousels, scrolling or any screen people tap and wait on. Applies 19 UX principles (visual stability through toast stacking) with concrete sizes, timings and thresholds, and flags where a design breaks them.
---

# UI principles: 19 more

Pick the ones that fit the screen; most screens need four or five. When you build, apply the rules quietly and mention the important choices in one line each. When you review, list each problem with the principle it breaks, where it happens, and the fix.

1. **Visual stability.** Reserve space for late content (fixed size, `aspect-ratio`, `min-height`). Never insert content above something the user is about to tap. Animate `transform`/`opacity`, not `top`/`height`/`margin`. CLS ≤ 0.1 good, > 0.25 poor.
2. **Shared element transition.** The tapped element grows into the next screen (same element's bounds and radius), 400–500ms, `cubic-bezier(0.32, 0.72, 0, 1)`, `object-fit: cover`. View Transitions API or Motion `layoutId`. Reduced motion: crossfade.
3. **Chunking.** Group long numbers as people type, keep the caret, accept pasted input, strip spaces before validating, tabular-nums.
4. **Direct manipulation.** Dragged elements move 1:1 with the pointer, no easing; keep the grab point; `setPointerCapture` + `transform`; momentum only after release; always a tap/keyboard alternative (WCAG 2.5.7).
5. **User control and freedom.** Act at once and offer Undo in a snackbar (4–10s), keep the real delete pending until it closes. Confirm dialogs only for irreversible actions, with the action named on the button.
6. **Odometer effect.** Roll changed digits only, fixed-width columns, tabular figures, up when rising and down when falling, ~300ms per digit, right-most first ~30ms apart. Not for constantly refreshing tables; swap under reduced motion.
7. **Menu aim.** Don't switch submenus while the cursor moves inside the triangle toward the submenu (~300ms delay); Floating UI `safePolygon`.
8. **Skeleton screens.** Skeleton for full-page loads with the real layout's sizes; fade content in ~160ms; one linear shimmer across all shapes; <1s show nothing, spinner for a small module, progress bar past ~10s; no shimmer under reduced motion.
9. **Elevation.** Picked-up items scale 1.03–1.06, tilt 2–4°, deep shadow, spring ~150ms; on dark UIs also lighten the surface; show the drop placeholder.
10. **Scrim.** Dim behind modals: 32% on light, 60–75% on dark. Fade in ~200ms, out faster. Lock scroll. No scrim for menus, popovers, toasts.
11. **Shape morphing.** Button → circle spinner (~200ms) → springs back with a drawn check (~180ms). Keep centre fixed, block double submits, `aria-busy`. Under ~1s skip the spinner.
12. **Illusion of completeness.** Cut the last item of a scrolling row in half (3.5 across); snap to item starts. Don't end sections exactly at the fold.
13. **Inline validation.** Show rules up front and tick them as they're met; errors on blur, then live; reserve space; `aria-describedby`.
14. **Inertial scrolling.** Only for custom surfaces: decay release velocity exponentially (0.998/ms), rubber band at edges.
15. **Change blindness.** Carry the eye to off-focus changes (fly a copy ~400ms, then one 1→1.16 pop ~200ms) or put feedback where they tapped; announce with `aria-live`.
16. **Progressive disclosure.** ~3 basics up front, the rest behind "Advanced · N more"; max two levels.
17. **Common fate.** Things moved together move on the same path, same frame, no stagger.
18. **Visibility of system status.** 0.1s instant, 1s flow, 10s attention limit. Past ~10s show progress with percent and a rounded estimate, allow cancel, never move backwards.
19. **Toast stacking.** Sonner defaults: 3 visible, 14px offset, 5% scale per step, expand on hover, ~4s, 356px, `aria-live="polite"`, never over the main action.

## Quick checks before you ship
- Does anything move or jump after the page first loads?
- Does every drag stay 1:1 and have a tap or keyboard alternative?
- Can people undo instead of confirming, and does every dialog name its action?
- Does every wait longer than about 10 seconds show real progress?
- Are form errors shown on blur, never while typing?
- Does every change people need to notice happen where they're looking?
- Does it still work with `prefers-reduced-motion` turned on?
