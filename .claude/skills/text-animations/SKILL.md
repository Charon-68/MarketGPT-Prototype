---
name: text-animations
description: Use when someone wants a text animation on a website, hero, headline, counter, badge, or video title, or names one of these effects - split-flap, typewriter, scramble decode, mask rise, gradient flow, word stagger, variable weight, marker highlight, number count-up or odometer, rotating word, scroll reveal, outline to fill, RGB glitch, text on a path, squiggle underline, 3D extrude, text mask, strike and replace. Gives the timing, easing and build trick for each so the result looks crafted.
---

# Text animations

18 text animations with the numbers that make them look good. Build the one that was asked for in whatever the project already uses (plain CSS and JS, React, Motion, GSAP). If nothing was named, pick the one that fits the job: counters get the odometer, hero headlines get mask rise or word stagger, "before and after" copy gets strike and replace.

Rules for all of them:

- The main move takes 500 to 800ms. Nothing that matters moves faster than 350ms, or people miss it.
- Ease out for things arriving (`cubic-bezier(.16,1,.3,1)`), ease in for things leaving (`cubic-bezier(.7,0,.84,0)`), ease in-out for things that travel (`cubic-bezier(.65,0,.35,1)`).
- Stagger letters 25 to 40ms apart and words 120 to 150ms apart.
- Animate only `transform`, `opacity` and `filter`. Split text into spans with `aria-hidden="true"` and keep the full string in an `aria-label` on the parent so screen readers read it once.
- Under `prefers-reduced-motion: reduce`, show the final state with no motion.
- Run it once when it comes into view (IntersectionObserver), not on page load below the fold.

## 1. Split-flap
Like an airport departures board. One tile per letter: a dark rounded box split by a 3px seam. Each tile flips through the alphabet in order, one letter every 45 to 60ms, and stops on its own letter. Start each tile 5 + i letters before its target so the left tiles land first and the rest follow. Each flip uses four halves: a static top half showing the next letter, a static bottom half showing the current letter, a top flap with the current letter that rotates `rotateX(0 → -90deg)` around the seam, then a bottom flap with the next letter that rotates `rotateX(90 → 0deg)`. Put `perspective: 420px` on the tile and darken each flap as it turns (`brightness` 1 → 0.1). Use a monospace font.

## 2. Typewriter
40 to 60ms between letters, about 150ms after punctuation. Each letter drops in 10px over 110ms with ease out. Caret solid while typing, then blinks 260ms on/260ms off. Reserve the full width up front (render the untyped letters invisible after the caret) so centred text doesn't slide.

## 3. Scramble decode
Letters appear left to right as random symbols (`!<>-_/[]{}=+*^?#%&01`) about 30ms apart, swap symbols every 45ms, then lock into the real letter one at a time, 85ms apart. When a letter locks, flash it in the accent colour with a glow and scale 1.18 → 1 over 220ms, then settle to the text colour. Monospace, fixed width per letter.

## 4. Mask rise
Wrap each line in a box with `overflow: hidden` and the line's exact height. Each letter starts at `translateY(110%) rotate(9deg)` with `transform-origin: 0 100%` and rises to 0 over 620ms with ease out, letters 32ms apart, the second line 60ms behind the first. Exit up through the same mask with ease in.

## 5. Gradient flow
`background-clip: text; color: transparent`; 4 colours with the first repeated at the end, `background-size: 200% 100%`, animate `background-position` by exactly one period. Second layer: a narrow white sheen at 105deg that sweeps once. Blurred copy behind (blur 40px, opacity .55).

## 6. Word stagger
Each word from `translateY(-60px)`, `blur(16px)`, opacity 0, 140ms apart, 520ms ease out. After the last word lands, wipe a highlight behind it: `scaleX(0 → 1)` from the left over 360ms.

## 7. Variable weight
Variable font with a wide weight range. Per-letter `font-variation-settings: 'wght' N` following a cosine of time minus index (100 ↔ 900), one pass every 1.2 to 1.6s.

## 8. Marker highlight
SVG path with rough uneven ends, rotated about -1.5deg, behind the text with `mix-blend-mode: multiply`, a slightly darker stripe along the bottom. Reveal left to right with a clip rect over 700ms, ease in-out.

## 9. Number count-up
Odometer columns with `overflow: hidden`, strip of 0–9 repeated; right columns spin more turns and finish 70ms later than the one to their left; ease out, 700–900ms, tabular-nums, `mask-image: linear-gradient(transparent, #000 22%, #000 78%, transparent)`.

## 10. Rotating word
The changing word sits in an `overflow: hidden` slot. Old word rolls up out, next rolls up in, 350ms ease in-out, while the slot's width animates to the new word's width so the text before it never jumps. Hold each word 1.5 to 2s.

## 11. Scroll reveal
Words go from opacity 0.16 → 1 tied to scroll progress, each just after the one before (`animation-timeline: view()` or a scroll listener). Big text (48px+).

## 12. Outline to fill
Outline the word (SVG stroke or `-webkit-text-stroke`), fill behind it with a sine-topped liquid path (amplitude ~12px) clipped to the text, rising over 900ms ease in-out while the wave moves sideways.

## 13. RGB glitch
Red and cyan copies (`mix-blend-mode: screen`) under white text. Bursts of 300–500ms: every 50ms random offsets up to 22px, 3–4 band slices (`clip-path: inset()`) jumping up to 45px. Outside bursts keep a 2–3px split. Faint scanlines.

## 14. Text on a path
SVG `<textPath>` on a circle with `textLength` = circumference, phrase repeated 2–3 times, rotating ~10s per turn around a solid centre button with an arrow that scales ~6% on hover.

## 15. Squiggle underline
Sine path (amplitude ~10px, wavelength ~160px, 8–10px stroke, round caps), drawn with `stroke-dashoffset` over 600ms ease in-out, then phase shifts slowly so it wiggles.

## 16. 3D extrude
20–30 copies behind the word along one angle, darker further back; depth grows 0 → full over 600ms ease out; angle swings ±35deg slowly; thin dark stroke on the front face.

## 17. Text mask
Image or video inside very heavy letters, panning slowly; payoff scales the word 1 → 9 into one letter (ease in, ~600ms) while the full image fades in.

## 18. Strike and replace
Thick red line through the old word (`scaleX(0 → 1)`, tilted -3deg, 350ms). Old word moves up, scales to 0.55, fades to 45%; new word rises from below out of a 10px blur over ~450ms ease out, styled metallic gold with a bronze outline, small hard shadow and one glint sweep.

## Quick checks
- Does the main move finish in under a second?
- Does any text jump sideways while it animates?
- Does a screen reader get the full text once?
- Is it off under reduced motion?
