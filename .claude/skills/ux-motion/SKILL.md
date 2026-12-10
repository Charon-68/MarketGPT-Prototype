---
name: ux-motion
description: Use when building or reviewing UI animation, transitions, hover and press states, menus, modals, toasts, drag interactions, or any interface where something moves. Applies 20 animation and UX principles (squash and stretch through frequency of use) with concrete timings, easings and sizes, and flags where a design breaks them.
---

# UX motion: 20 principles

Pick the ones that fit the moment; most screens need four or five. When you build, apply the rules quietly and mention the important choices in one line each. When you review, list each problem with the principle it breaks, where it happens, and the fix.

1. **Squash and stretch.** On a press or bounce, scaleX 1.1 / scaleY 0.9, 80–150ms. Physical, playful elements only (toggles, like buttons, draggable cards). Never text, numbers or data.
2. **Anticipation.** A 60–200ms wind-up opposite the main move, ~5–25% of its distance. Only for launches and big moves.
3. **Stagger.** 30–60ms between items, whole cascade under ~300ms; after 6–8 items show the rest together.
4. **Follow through.** Children lag the parent 20–60ms, or a spring with damping ratio ~0.7–0.85.
5. **Slow in, slow out.** Enter `cubic-bezier(0.16, 1, 0.3, 1)`, leave `cubic-bezier(0.7, 0, 0.84, 0)`, travel `cubic-bezier(0.65, 0, 0.35, 1)`. Linear only for spinners, progress bars, marquees.
6. **Moving in arcs.** Diagonal travel: different easings on x and y so the path bends. Moves under ~40px can stay straight.
7. **Secondary action.** A smaller motion backing up the main one (check draws while the button turns green). Cut it if it competes.
8. **Snappy timing.** Hover/press 100–150ms; most transitions 150–300ms; large panels up to ~400ms; over 500ms only for one-time moments.
9. **Exaggerated feedback.** Pop to 1.2x, shake 3 times over ~300ms. Only for moments that matter.
10. **Solid drawing in 3D.** Layered shadows, top-edge highlight, tilts up to 10–15° with `perspective` 800–1200px.
11. **Origin awareness.** Grow from the trigger (`transform-origin`; Radix `--radix-popover-content-transform-origin`).
12. **Fitts's law.** Targets ≥ 44×44pt / 48×48dp; pad hit areas; frequent actions near the pointer or thumb.
13. **Rubber banding.** Past the edge: `offset = (1 - 1 / (drag * 0.55 / size + 1)) * size`, spring back on release.
14. **Hick's law.** Fewer choices, group the rest, mark the recommended one.
15. **Von Restorff.** One standout element per view.
16. **Doherty threshold.** Feedback within 100ms, response within 400ms, otherwise optimistic UI, skeleton or progress.
17. **Interruptible motion.** Animate from the current value; never block input; avoid keyframes for reversible things (menus, drawers, toggles).
18. **Fast closing.** Open ~250ms ease-out, close 100–150ms ease-in.
19. **Peak-end rule.** Give the end of a flow a real moment; fix the most frustrating step first.
20. **Frequency of use.** The more often it's used, the less it animates. Always respect `prefers-reduced-motion`.

## Quick checks before you ship
- Does every animation have a reason (feedback, orientation or emphasis)?
- Are durations inside the ranges above, and does closing run faster than opening?
- Does every popover, menu and modal grow from its trigger?
- Can a user interrupt or reverse anything that moves?
- Does the UI respond within 100ms to every click and tap?
- Does it still work with `prefers-reduced-motion` turned on?
