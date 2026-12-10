---
name: ui-principles-3
description: Use when building or reviewing carousels, lists that reorder, loading and waiting states, delete flows, tooltips, onboarding checklists, screen transitions, address and phone forms, bottom sheets, pricing pages, settings or any screen people tap and wait on. Applies 19 UX principles (scroll snap through aesthetic-usability) with concrete sizes, timings and thresholds, and flags where a design breaks them.
---

# UI principles: part 3

Pick the ones that fit the screen; most screens need four or five. When you build, apply the rules quietly and mention the important choices in one line each. When you review, list each problem with the principle it breaks, where it happens, and the fix.

1. **Scroll snap.** `scroll-snap-type: x mandatory` + `scroll-snap-align: start|center`; `scroll-snap-stop: always` for step-like cards; counters/dots move by one per card; `proximity` for tall vertical content.
2. **Jakob's law.** Put things where other apps do. Break conventions only for a big gain, and teach the new spot.
3. **Object constancy.** Sorting/filtering slides items to new spots (FLIP, 250–400ms ease-out, Motion `layout`, stable keys). Reduced motion: crossfade.
4. **Labor illusion.** Name each real step as it happens (~1/s) and fill results in as they arrive. Only show real work; never add delay to fast work.
5. **Poka-yoke.** Irreversible actions: type the name to enable the named button. Otherwise prevent errors with constraints; if undoable, offer Undo instead.
6. **Hover delay.** First tooltip waits 500–700ms, neighbours open instantly within ~300ms (`skipDelayDuration`); close on leave; never put essential info only in a tooltip.
7. **Goal gradient.** Checklists start partly full by counting what's already done; show percent and steps left; shortest task next.
8. **Spatial model.** Forward slides in from the right, back slides out right; sheets come up from the bottom; tabs don't slide. Stay consistent.
9. **Tesler's law.** The app carries the complexity: autofill from what it knows, detect types, default from locale; always editable.
10. **Sticky headers.** `position: sticky; top: 0` section headers with solid backgrounds; short on mobile.
11. **Feedforward.** Preview the result before commit (hover preview, live slider value, drop-zone highlight, buttons that name the outcome); undo the preview on leave.
12. **Fling.** Close sheets past ~25% height or > ~0.4px/ms downward; continue from release velocity; keep a close button.
13. **Spinner delay.** Wait ~300ms before showing a spinner; once shown keep it ≥ ~500ms; keep old content in place while loading.
14. **Common region.** Group with a shared background/border; padding inside > gap between; one level of boxes, two at most.
15. **Recognition.** Show options (recents, frequent, autocomplete) instead of making people remember; shortcuts are an extra path, never the only one.
16. **Signifiers.** Small hints of what's possible (handles, chevrons, cut-off last card); answer a missed gesture with a 300–500ms hint.
17. **Proximity.** Space inside a group ≤ half the space between groups; labels closer to their own field.
18. **Postel's law.** Accept input in any reasonable format, normalize, show back cleanly; reject only wrong meaning.
19. **Aesthetic-usability.** Polish the most-used actions; in tests, watch behaviour, not just opinions.

## Quick checks before you ship
- Does every swipe land on a whole card, and does every list reorder by sliding?
- Are the main things where other apps put them?
- Does anything irreversible need its name typed first?
- Do fast loads skip the spinner, and do slow ones name the work?
- Is the app filling in what it can, and accepting input however it's typed?
- Can people see the result before they commit?
- Does it still work with `prefers-reduced-motion` turned on?
