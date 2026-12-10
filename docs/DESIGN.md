# MarketGPT design brief: glass and space (UI polish pass)

Status: **direction chosen: a blend** (the user asked for "good things from both"). Observatory is the base; the listed Orbit pieces are added on top.

## Chosen: Observatory base + Orbit highlights

| Area | Decision | From |
|---|---|---|
| Static chrome (sidebar, top bar, cards) | Rim-lit glass: translucent fill, hairline rim, inner highlight, specular sheen; no blur, no bend | Observatory |
| Data surfaces | Near-opaque `--glass-fill-strong` | both |
| Refraction | Moving and floating pieces: ⌘K, popovers/menus/selects, slider thumb while held. Plus **KPI tiles bend at the rim on hover** (one tile at a time, so still ≤ 3 layers) | Observatory + Orbit |
| Starfield | Two depth layers with slow drift and scroll parallax; medium density (~1 star per 4,000 px², ¼ on mobile); soft twinkle | Orbit depth, Observatory restraint |
| Cursor tracer | **Visible**: a short fading trail of star dust along the pointer path, nearby stars brighten and lean away 2–4px, then spring back | Orbit |
| Specular | Follows the cursor on the hovered glass element and the open ⌘K panel; fixed top-left elsewhere | Observatory |
| Springs | `bounce: 0` for chrome; lenses `bounce: 0.2` with a velocity stretch (the tab lens squashes along its travel, like a drop) | Orbit lenses |
| Entrances | One 6px rise + fade, 30ms stagger, max 6, first load only | Observatory |
| Brand | No nebula; brand colour only in active states, focus, copilot accent | Observatory |
| Safety | Frame-time governor halves star count if frames run over 20ms | Orbit |
| Agentic tiles | Rim light travels the border only while an agent task runs | both |

Where the sections below disagree with this table, the table wins.

## What we're making

A calm, precise analytics workspace that feels physical: surfaces have weight, light catches their edges, and motion settles the way objects do. The data stays the hero. Glass is for chrome and containers, never behind a dense table or chart.

## Research, briefly

**The liquid-glass reference (bilalgursen/liquid-glass, MIT)** uses two techniques:
1. **WebGL2 lenses per control.** Buttons, switches and sliders are canvases that draw their own track and label, then bend *that* through a shader (bevel, refraction, frost, rim, caustic) with springs (`omega`/`zeta`; hover swell 17/0.42 and 12/0.34 so width and height wobble out of phase). The lens bends only what the control draws itself, not the page behind it.
2. **Page glass with SVG displacement.** A signed-distance function of the shape is baked into a displacement map (R/G = x/y offset, strongest at the rim, `ratio^8` falloff). `backdrop-filter: url(#filter)` with `feDisplacementMap` then bends the live page under a DOM element.

**We won't install the kit.** Its own rules forbid editing its files, it needs two beta packages (`@ui-sdk/core`, `@ui-sdk/react`) plus an icon set, and it would duplicate the Radix/shadcn controls whose keyboard and ARIA behaviour we already rely on. We'll implement the documented *technique* ourselves, in a small `components/glass/` module, and credit it.

**Browser support (caniuse, kube.io):** plain `backdrop-filter` (blur, saturate) works in current Chrome, Safari and Firefox. `backdrop-filter: url(#svg)` refraction **renders only in Chromium.** Safari and Firefox get a frosted fallback with the same rim and specular light, just without the bend. Any ancestor with `opacity < 1`, `filter`, `mask` or `will-change` becomes a *backdrop root* and blinds the glass inside it; the layout has to avoid that.

**Design-engineering practice** (Vercel interface guidelines, Emil Kowalski, Rauno Freiberg):
- **What to animate:** only `transform` and `opacity`, never `transition: all`.
- **Duration:** under 300ms for UI motion.
- **Interruptibility:** every animation can be cancelled or redirected mid-flight, so we use springs, which retarget from the current velocity.
- **Keyboard actions:** don't animate keyboard-initiated actions. ⌘K and arrow keys respond instantly.
- **Interaction states:** `:focus-visible` rings, hover and press have *more* contrast than rest, hit targets ≥24px (44px on touch), and motion originates from its trigger.
- **Numbers and alignment:** tabular numerals for anything compared; optical ±1px alignment over geometric.
- **Depth:** at least 2 shadow layers, semi-transparent hairline borders, concentric radii (child ≤ parent).
- **Dark mode:** `color-scheme: dark`.
- **Reduced motion:** swaps movement for a short fade.

**The key insight for this product.** On a near-black starfield, *blur barely shows*: blurred black with a few dots is still black. What makes glass read on dark is **edge light** (a 1px rim, a specular highlight that follows the light source) and **refraction at the rim** (stars visibly kink as an edge passes over them). Blur is also the expensive part: every blurred layer recomputes whenever the animated canvas behind it changes. So most surfaces get *rim-lit glass* without a backdrop blur, and real refraction is spent on the few pieces that move.

## Two directions

### A. "Orbit" (bolder)

- **Refraction:** on the sidebar edge, top bar, ⌘K panel, menus, and the sliding tab, switch and slider lenses. KPI tiles refract at their rim on hover.
- **Starfield:** a denser field (about 1 star per 2,500 px² on desktop) with slow parallax drift in two depth layers and a soft twinkle. The cursor leaves a **visible tracer**: a short fading trail of brightened stars, and stars within about 120px lean 2–4px away from the pointer and spring back.
- **Specular light:** a highlight on every glass edge tracks the cursor (light direction = pointer angle from the element centre).
- **Motion:** springs with a little life (`bounce: 0.15–0.25`) on lenses and entrances. Page sections arrive in a choreographed stagger (40ms, max 8 items). The copilot's tiles "breathe" a travelling rim light while the agent works.
- **Brand glow:** kept as a faint nebula behind the starfield, tinted by `--brand`.
- **Risk:** more GPU work; on low-end laptops the tracer and parallax may drop frames, so it needs a frame-time governor that halves star count if frames run over 20ms.

### B. "Observatory" (quieter), **recommended**

- **Refraction:** only where something *moves*: the tab indicator lens, switch knob, slider thumb, ⌘K panel and open menus. Static chrome (sidebar, top bar, tiles) is rim-lit glass: a translucent fill, hairline border, inner top highlight and a soft specular sheen, with no blur and no bend.
- **Starfield:** sparse (about 1 star per 6,000 px² on desktop, ¼ of that on mobile), one depth layer, twinkle at low amplitude (opacity ±25%, 3–7s periods, randomised phase). The cursor **tracer is subtle**: stars within about 90px brighten and drift up to 2px along the pointer's motion, then ease back over about 600ms. The effect reads as a faint wake, not a trail line.
- **Specular light:** follows the cursor only on the element under it (and the ⌘K panel). Elsewhere it is fixed from the top-left.
- **Motion:** critically damped springs (`bounce: 0`) for everything except the moving lenses, which get `bounce: 0.15` so they settle like liquid. Entrances are a single 6px rise plus fade, stagger 30ms, max 6 items, first page load only, never on navigation back.
- **No nebula:** the brand colour appears only in the active state, the focus ring and the copilot accent.
- **Why recommended:** a dashboard is looked at for minutes, not seconds. Quiet chrome keeps attention on numbers, and the effect earns its "wow" on interaction (the lens sliding between tabs, ⌘K opening over the stars) rather than at rest. It is also the safer path to Lighthouse ≥90 and AA contrast.

Both directions share everything below.

## Tokens (shared; values differ per direction only where noted)

**Colour (dark):**
| Token | Value | Use |
|---|---|---|
| `--space` | `oklch(0.085 0.008 275)` | page background behind the starfield |
| `--star` | `oklch(0.97 0.01 250)` | star core, at 35–90% alpha |
| `--glass-fill` | `oklch(1 0 0 / 4%)` (B), `/ 6%` (A) | chrome surfaces |
| `--glass-fill-strong` | `oklch(0.16 0.01 275 / 88%)` | **data surfaces**: charts, tables, SQL, copilot answers. Near-opaque, so contrast never depends on what's behind |
| `--glass-rim` | `oklch(1 0 0 / 9%)` | 1px border |
| `--glass-highlight` | `oklch(1 0 0 / 14%)` | inset top edge (`inset 0 1px 0`) |
| `--glass-specular` | radial white at 10% (B), 16% (A) | moving sheen, `mix-blend-mode: plus-lighter` |
| `--glass-shadow` | `0 1px 1px oklch(0 0 0 / 40%), 0 8px 24px -8px oklch(0 0 0 / 60%)` | two layers |

Text on glass uses the existing `--foreground` and `--muted-foreground`. With the fill floor above, measured against the brightest star alpha, both clear 4.5:1 (body) and 3:1 (large or UI). This will be verified with real measurements, not assumed. Status colours and platform series stay as they are; they were CVD-validated.

**Radius (concentric):** panels 20px, tiles and cards 16px, controls 10px, chips and badges 6px, lens = control radius minus its 3px inset.

**Blur and refraction:** frosted fallback `blur(16px) saturate(150%)`. Refraction displacement scale is 18px at the rim with `ratio^6` falloff; the bevel is 30% of the smaller half-size. At most **3 refracting layers on screen at once**, and none on mobile; there, everything is rim-lit.

**Springs (Motion, `type: "spring"`):**
| Preset | Settings | Use |
|---|---|---|
| `snap` | `visualDuration 0.18, bounce 0` | press, hover, toggles |
| `glide` | `visualDuration 0.32, bounce 0` | panels, popovers, ⌘K |
| `lens` | `visualDuration 0.36, bounce 0.15` (A: 0.25) | sliding tab, switch and slider lenses |
| `settle` | `visualDuration 0.5, bounce 0` | page entrance |

**Durations:** colour and opacity hover 120ms ease-out; press feedback immediate (`scale 0.97` on pointer-down, my choice, not from the sources); entrance ≤ 250ms; stagger 30ms (B) or 40ms (A); reduced motion means a 150ms fade only, starfield static, no tracer, refraction kept but never animated.

**Type:** Inter, as now. Tabular numerals on every metric, table and axis. Tracking `-0.02em` for headings ≥ 24px and `+0.04em` for small caps labels. No new font.

## Component plan (`components/glass/*`)

- **`GlassSurface`:** the primitive. `variant: chrome | data | floating`, `refract?: boolean`, and a pointer-tracked specular via CSS variables (`--lx`, `--ly`), updated on `pointermove` with rAF, no React re-render.
- **`useRefraction(ref, shape)`:** builds the displacement map for an element's size (cached by size and radius) and registers one SVG `<filter>`; Chromium only, detected once.
- **`Starfield`:** one fixed `<canvas>` behind the app. Canvas 2D (no WebGL needed at these densities), DPR-capped at 2, started after first paint and idle, paused on `visibilitychange` and when off-screen, static under reduced motion or `?static`, and not rendered in print.
- **Restyled shadcn parts:** Button (glass and solid variants), Tabs (sliding lens via shared `layoutId`), Switch (knob lens), Slider (thumb lens), Popover, DropdownMenu, Select and Command (floating glass), Sidebar (chrome glass), KPI tiles (chrome glass with data-strong inner value area). Radix keeps all keyboard and ARIA behaviour.
- **"Agentic" tiles:** a rim light that travels the tile border *only while an agent task runs* (copilot streaming, report regenerating). It stops at rest, so it carries information.
- **Print and portal PDF:** a `@media print` reset removes glass, starfield, shadows and blur. The portal gets glass chrome but keeps data surfaces solid.

## Light mode

Recommended: keep the toggle. Light becomes "paper": no starfield, glass turns to white frost with a soft shadow, and all the same primitives and springs apply. The starfield and refraction are dark-mode features.

## What NOT to do

- No glass behind tables, charts, SQL or long text; those sit on `--glass-fill-strong`.
- No gradient text, animated gradient borders, glowing blobs, or purple-blue "AI" haze. (The current `.text-gradient-brand` on the landing gets toned down.)
- No `transition: all`, no animating width, height, top or left, no layout shift from motion.
- No bounce on data: numbers, chart bars and table rows never overshoot.
- No motion on keyboard-initiated actions (⌘K opens instantly, arrow keys move instantly), and nothing that blocks input while animating.
- No parallax tilt on cards, no cursor-following blob, no custom cursor.
- No Apple names, icons, logos or copied assets. The look is *inspired by* iOS 26's material, built from public techniques.
- No new runtime dependencies. Motion, Tailwind and Radix already cover this.
- No more than 3 refracting layers at once, and none on mobile.

## Quality bars (from the request)

- **Performance:** Lighthouse ≥ 90 on the overview, no CLS from motion, starfield ≤ 2ms per frame on a mid laptop, paused when hidden.
- **Accessibility:** WCAG AA on glass (measured), visible focus rings, keyboard-complete menus, tabs and sliders, and full reduced motion (`MotionConfig` and `?static` still work).
- **Responsive:** desktop and 375px, no horizontal overflow.
- **No regressions:** snapshot fallback, copilot streaming, verifier chips, client portal and print/PDF (plain).
- **Landing footer:** keeps "concept build, not affiliated with YPoint Combinator".

## As built (2026-12-10)
- **Files:** `components/glass/{starfield.tsx, glass-light.tsx, refraction.ts, use-refraction.ts}`, `lib/motion.ts`, and the materials in `app/globals.css` (`glass-chrome`, `glass-data`, `glass-float`, `glass-specular`, `glass-refract-hover`, `glass-working`, `press`). They are Tailwind `@utility`s, so `dark:` and other variants work on them. Tiles override a fill through `--glass-fill-data` / `--glass-fill-chrome`, not with `bg-*`, which loses to the utility.
- **Refraction where it runs:**
  - ⌘K and dialogs (popovers, menus, selects and hover cards dropped it in the motion pass: see below);
  - the slider thumb while it is held;
  - KPI tiles on hover.
  It needs Chromium and a fine pointer. Elsewhere `-webkit-backdrop-filter` gives plain frost, and touch screens never build a lens.
- **The main panel** is 62% space-dark over the sky, so stars stay visible but quiet behind the data. Full brightness shows only in the margins.
- **Not built:**
  - velocity stretch on the tab lens (it springs, `SPRING.lens`, bounce ≈0.2, and doesn't stretch);
  - the ToggleGroup lens;
  - a scroll-linked specular.
  All three are worth doing later, none needed for the demo.

## Motion pass (`feat/ui-motion`, 2026-12-10)

**The rule: frequency of use.** The more often something is used, the less it moves.
- The landing page is seen once per visit, so it may be expressive.
- The workspace is used for minutes at a time. It stays quick and quiet: ≤300ms, transform and opacity only, and nothing animates on a keyboard-initiated action.
- Anything used many times a minute (chips, menus, tooltips, ⌘K) gets the least motion.

**Tokens.** New CSS tokens sit next to the glass ones in `app/globals.css`:
- `--ease-out` (0.22, 1, 0.36, 1) and `--ease-in-out` (0.65, 0, 0.35, 1);
- `--dur-quick` 180ms, `--dur-collapse` 220ms, `--dur-shake` 360ms, `--dur-fade` 280ms, `--dur-letter` 320ms;
- `--stagger-letter` 20ms.

`lib/motion.ts` mirrors them for Motion as `EASE`, `DUR` and `STAGGER`, next to the existing `SPRING` presets. No new dependency.

**Still frames.** `useStill()` (`lib/use-still.ts`) is true under reduced motion or `?static`. A boot script in `<head>` (`lib/motion-boot.ts`) marks `html.static-motion` before first paint. Every new effect has a finished pose that it shows under either condition, and the screenshots use it.

**What was built:**
- **Landing hero.**
  - The h1 is in the server HTML at full opacity; the old opacity-0 entrance is gone, so the largest paint no longer waits for JavaScript.
  - The wordmark letters rise in with a 20ms stagger (~500ms total). This runs on the first visit per session only (`sessionStorage`) and is skipped under `?static` or reduced motion.
  - The hero recedes over the first 60vh of scroll (scale 1→0.94, lift 24px, eased in-out). The fade (to 0.4) is on the h1 and lede only, never on the glass badge.
  - The product frame grows from scale 0.9 with a 28px radius to full size with 16px, scroll-linked. Both are pose-to-pose with eased interpolation, never linear.
- **Holographic showcase card** (landing only, `components/landing/holo-card.tsx`).
  - A recorded copilot answer with its verifier chip.
  - It tilts at most 6°, with a brand-tone sheen and a glare that follows the pointer, and springs back flat with `SPRING.settle`.
  - Fine pointer only; it is flat under `?static` and on touch.
- **Overlays.** Popovers, menus, selects, hover cards, tooltips and dialogs enter from scale 0.97 plus a fade, in 100ms. ⌘K fades with no zoom (75ms).
- **Collapsibles** animate height to and from `auto`:
  - `interpolate-size: allow-keywords` is set on `:root`, but the keyframes use Radix's measured `--radix-collapsible-content-height`, so every browser animates, not only Chromium;
  - they snap instantly under reduced motion.
- **Shake** (`lib/shake.ts`, `animate-shake`): translateX 0, −10, 10, −6, 6, −3, 0px over 360ms.
  - It is used on the settings hex field (on blur), an oversized logo and a too-short copilot question.
  - Each case also sets `aria-invalid` with written error text, so the shake is never the only signal. It is off under reduced motion.
- **Upload stepper.** Steps slide 16px plus a fade in the direction of travel (forward enters from the right, "Start over" from the left), 180ms each way.
- **Tooltips.** `skipDelayDuration` is 400ms, so moving along a toolbar doesn't wait again.
- **Hit areas.** `hit-area` adds an invisible `::after` that makes a control at least 24px on a fine pointer and 44px on touch. It is on icon buttons (topbar, sidebar trigger, send/stop), fact chips and the slider thumb (measured: 28px icons get 46px touch targets).
- **Doherty.** If the API hasn't answered within 400ms, the topbar says "Connecting to the API…" until data or the snapshot fallback arrives.
- **Theme switch.** Only the starfield canvas fades (280ms) and then unmounts. next-themes still suppresses every other transition, so there's no transition storm.

**Fixed along the way:**
- Every shadcn overlay entrance had silently never run. The classes are `data-open:` / `data-closed:`, but Radix marks state with `data-state`. Two `@custom-variant`s in `globals.css` now match both.
- With the entrances live, a popover's refraction made the text behind it legible through the glass (the lens skipped the frost). Floating glass now chains frost and then the lens, and its fill went from 72% to 82%. Small floats (popovers, menus, selects, hover cards) dropped the lens and keep plain frost; it read as noise at that size. ⌘K and dialogs keep it.

**Cut:** none of the requested items. Not attempted: shared-layout transitions between workspace pages (they would break the "no motion on frequent actions" rule).

## Details pass (`feat/ui-details`, 2026-12-10)

Gaps from a design-tips review, presentation only: the model still never computes a number. Already in place before this pass and not redone: button press 0.97, entrances from 0.97, popover transform-origin, hover gated to fine pointers, the theme boot script, right-aligned table numbers, `scroll-mt` on anchors, validate-on-blur, blue-tinted greys, layered shadows, tooltip `skipDelayDuration`, the API-waking notice.

**Built:**
- **Link preview** (`app/opengraph-image.tsx`).
  - A 1200×630 image: a seeded star field, the wordmark, the headline, and "Concept build · not affiliated with YPoint Combinator".
  - `metadataBase` is the production URL; Vercel preview deployments use their own `VERCEL_URL`.
  - Open Graph and Twitter tags (`summary_large_image`) are set on the root layout.
  - The portal and print routes inherit only these generic tags, so no client name or number reaches a shared link. Both are `noindex`.
- **ErrorState** (`components/app/error-state.tsx`) replaces the error cards on the overview, alerts, advisor, report, data quality and evals.
  - It shows what happened in plain words and the technical message in muted mono, with `role="alert"`.
  - "Try again" calls the query's `refetch` and reads "Retrying…" (disabled) while it runs.
  - With no data at all, the card stands alone: no skeletons pulsing under it forever.
- **Reset brand.**
  - The header button is labelled "Reset brand", alone and quiet (ghost, turns critical on hover).
  - It resets at once and shows a toast with **Undo**, which restores a copy kept in memory. No confirm dialog.
  - When the brand is already on the defaults, it says so instead.
- **Empty states with a next step.** Each gets one button, and it is the view's only primary:
  - Alerts: "Show all severities", else "Show expected moves", else "Ask the copilot what changed" (deep link with a starter question).
  - Data-quality checks filter: "Show all checks".
  - Lineage: "Upload a CSV export".
  - AI ops: "Open the copilot". Its stale hint now names `GEMINI_API_KEY` (ADR-024).
  - ⌘K: anything typed (≥2 characters) can be asked ("Ask: “…”"), so a search never dead-ends.
- **Landing CTAs:** h-12 (h-13 on sm+), px-7, text-base. Each is still the only primary in view, the secondary link stays ghost, and they measure 48px at 375px.
- **Toasts:** sonner 2.0.8 has no `pauseWhenPageIsHidden` prop, but its timer already pauses on `visibilitychange` (`useIsDocumentHidden`). Hover-pause is unchanged. No code needed.
- **Status swap** (copilot "Connecting" → "Checking anomalies…").
  - Uses `AnimatePresence mode="popLayout"`: the new line enters from opacity 0, 2px blur and y 4px, and the old one leaves the same way upward, in 180ms ease-out.
  - The live region announces an sr-only copy; the animated lines are `aria-hidden`.
  - It is plain text under still frames.
- **RollingNumber** (`components/kpi/rolling-number.tsx`), on overview and portal KPI tiles.
  - It takes the already-formatted string and rolls only the digit columns that changed (translateY, 300ms ease-out, 20ms stagger right to left). Other characters swap instantly.
  - Tabular numerals; nothing rolls on first render.
  - The 0–9 strip is CSS generated content, so it is never copied or read. The real value is in an sr-only span.
  - `will-change` is set only while rolling.
  - The overview query keeps the previous result during a client or date switch (`keepPreviousData`), so tiles stay mounted and roll instead of re-mounting.
- **Verified sweep:**
  - one light pass (600ms, ease-in-out, a transformed pseudo-element) across the Verified chip of the newest answer;
  - never loops, nothing on flagged or partial results, off under still frames.
- **Wake-up progress** (goal gradient, honest).
  - While the topbar shows a snapshot, a 2px bar under it fills by elapsed time against a typical 45s cold start, held at 90%, then completes and fades when `/health` answers.
  - The label reads "Waking the free API, usually under a minute · showing a snapshot meanwhile" (short form below xl). No fake step names.

**Audits:**
- **Baseline alignment:** mixed-size rows (KPI label + delta pill, Platforms "ROAS 3.02x", portal tiles) use `items-baseline`.
- **Headings:** in copilot answers they have more space above than below (mt-6/mb-1.5, and the next block's top margin drops to 1.5).
- **Hover:** instant on all-day items: table rows, DQ check rows, prompt rows, fact chips, toggles. Menu and cmdk items had no transition.
- **Easing:** nothing used ease-in; the sidebar's `ease-linear` slides are now `--ease-in-out`.
- **Pending labels:** every mutation button reads "…ing" and is disabled while pending: "Regenerating…", "Reading logo…", "Copying…", "Retrying…" ("Normalising…" was already there).
- **Specific labels:** "Regenerate report", "Upload logo" / "Replace logo", "Reset brand".

## Craft pass (`feat/ui-craft`, 2026-12-10)

**Method.** The four design skills now live in `.claude/skills/`:
- `text-animations`
- `ux-motion`
- `ui-principles`
- `ui-principles-3`

They replace `docs/design-skills/`. The Vercel web-interface rules were applied by reading them (no tool run). Impeccable and the Chrome DevTools MCP were reviewed but not run (see BUILD_LOG).

**Text effects.** Five effects, each played once, each with one reason. Every split-text element gives screen readers the full sentence once, from an sr-only span; the animated pieces are `aria-hidden`. (`aria-label` on a plain paragraph is ignored, so it can't carry the sentence.) Under reduced motion and `?static`, each one shows its final state.
- **Scramble decode** (`copilot/scramble-text.tsx`).
  - Applies only to the newest verified answer's fact chips; flagged answers don't decode.
  - Slots appear 30ms apart, symbols swap every 45ms, letters lock 85ms apart, each with a 220ms accent flash.
  - Each slot keeps the real character's width (laid out invisibly underneath), so nothing moves.
  - Cosmetic only: the final string is the API's formatted SQL value. It plays once per page load.
  - It runs beside the Verified sweep.
- **Rotating word** under the hero h1: "Ask about spend / ROAS / anomalies / pacing."
  - Holds each word 1.8s, rolls 350ms ease-in-out, makes one full cycle, and rests on "spend".
  - `aria-live="off"`.
  - The slot's width change is done as a transform: the slot's layout box never changes (a clip-path crops only top and bottom), and the line re-centres with translateX. A real width animation measured 0.0002–0.0003 layout shift per word, so this keeps CLS at 0.
  - The h1 itself is untouched.
- **Strike and replace** in How it works.
  - "Monday: three exports, one spreadsheet, a deck pasted by hand" is struck through in the brand accent (350ms) and steps back (scale and fade to 45%).
  - "One verified answer." then rises out of a 10px blur (450ms).
  - No time-saving claims.
- **Marker highlight** behind the report headline.
  - A gradient band runs across line breaks (`box-decoration-break: slice`), so growing `background-size` draws it line by line (700ms ease-in-out).
  - Blend: multiply in light, screen in dark. Print always uses the light marker multiplied into the page, shown finished.
- **Scroll reveal** on one landing statement ("Your clients will ask where a number came from…").
  - Uses CSS `animation-timeline: view()` inside `@supports`, so other browsers show full ink.
  - Words start at **0.5** ink, not the skill's 0.16, so large text keeps 3:1 contrast at every scroll position (Lighthouse flagged 1.4:1).

**UX principles:**
- **Origin awareness:** every popover, dropdown, select, hover card and tooltip scales from `origin-(--radix-*-content-transform-origin)`. The trigger-aligned select has no entrance by design.
- **Fast closing:** overlays enter in 180ms ease-out and leave in 70ms with `--ease-in` (cubic-bezier .7,0,.84,0), about 0.4× the entrance. Overrides:
  - sheets 260/120ms;
  - ⌘K 120/50ms with no scale (frequency of use);
  - alert cards leave in 120ms ease-in.
- **Spinner delay:** `useDelayedBusy` shows no spinner until 300ms of work, then keeps it at least 500ms. Labels ("Retrying…") and the disabled state still change at once. Used by every spinner: retry, regenerate, copy link, logo, upload, normalise, and copilot tool steps.
- **Hover delay:** tooltips use `delayDuration 500`, `skipDelayDuration 300`. Fact-chip popovers keep their 150ms hover-open: they are the hover preview of a number, not a tooltip.
- **Object constancy:**
  - Alert cards slide to their new places when the severity filter changes (Motion `layout="position"`, 300ms ease-out; `popLayout` exits).
  - Campaign rows slide when re-sorted.
  - Under reduced motion, layout animation is off. Alert cards fade in and out instead, and the campaign body crossfades (re-keyed by the sort).
- **Shape morphing** (`app/morph-button.tsx`) on "Regenerate report" and "Copy client portal link" (report and settings).
  - After 300ms of work the button narrows into a circle around a spinner. It uses clip-path, so nothing beside it moves.
  - It springs back (`--ease-lens`) with a check drawn in 180ms, then returns to its label after 1.6s.
  - Work under 300ms skips the circle. Double submits are blocked, and `aria-busy` is set.
- **Scrim:** dark-theme dialogs and sheets dim to 65%; light stays at 10% plus a blur. Menus, popovers and toasts get no scrim.
- **Change blindness:**
  - Verified copilot answers can be added to the client's report ("Add to report", stored in this browser like the brand). They show on the report and in print as "Added from the copilot", with their facts and SQL.
  - Adding one pops the sidebar's Reports item once (1 → 1.16 → 1, 200ms) and announces "Added to this week's report." through `aria-live`.
- **Sticky header:** the campaign table header sticks under the topbar with a solid `bg-card`, from `lg` up.
  - The card uses `overflow-clip`, not `hidden`, because a hidden overflow would trap the sticky header.
  - Below `lg` the table scrolls sideways in its own box, so the header can't stick to the page.
- **Labour illusion:**
  - Live copilot statuses already mapped one-to-one to real tool calls.
  - The recorded-answer replay did not: it slept about 0.35s + 0.25s per step plus 0.3s, under "Planning the analysis" and "Writing the answer". It now says "Loading the recorded answer" and streams the recorded steps with no added delay.
- **Illusion of completeness:** the only horizontal row on phones that isn't a table is the trend metric tabs. They ended exactly on a tab boundary, so "CPA" was hidden with no hint. The row now runs to the card edge (the last tab shows cut off) and snaps to whole tabs (`snap-x mandatory`).

**Small fixes found on the way:**
- `transition-all` is now explicit property lists (6 places).
- "…" replaces "..." in the ⌘K description.
- `ScopedLink` keeps `#hash` after the query string.
- The evals fit chart lost a 4px phantom scroll.
- The print platform table scrolls instead of overflowing 1.5px at 375px.

**Tokens added:**
- `--ease-in`, `--dur-exit`, `--dur-marker`, `--dur-strike`, `--dur-rise`, `--dur-pop`;
- `EASE_IN` in `lib/motion.ts`.

## Performance pass (`perf/mobile-paint`, 2026-12-10)

**Method.** Lighthouse 12 on the live site, with both the simulated and the real (DevTools) mobile throttling, plus layout-shift sources read in the browser. The Chrome DevTools MCP is installed, but its tools only load in a new session, so it wasn't used here.

**First paint.** The workspace now renders on the server per request (ADR-025), so phones paint the real sidebar, top bar and page title from the HTML instead of waiting for all the JS.

**Layout shift: every source found, and its fix.** Desktop is now CLS 0 in every run (it was 0.009 in half the runs before).
- **Campaign table and platform card** drew the lead-gen columns, then added Revenue/ROAS when the client's goal arrived. They now hold their skeleton until the overview says which goal applies, as the trend chart already did.
- **API status badge.** A badge appearing on a cold start grew the top bar's right-hand group leftwards.
  - From `sm` up it sits in a `flex-1` spacer and truncates to the free space (the full label is in the tooltip and read to screen readers).
  - On phones it is a fixed pill at the bottom of the screen, outside the header, because the header's backdrop-filter would trap a fixed child.
- **Report subtitle** wraps to two lines below `lg`. Two lines are now reserved, with the comparison on its own line.
- **Page-header actions** are `shrink-0 max-w-full`. They used to squeeze in beside a short title, then jump to their own line when the subtitle arrived.
- **The report's SQL button** reserves its space while loading.
- **Web-font swap:**
  - the ⌘K key cap has a fixed width, because ⌘ is outside the preloaded subsets;
  - the Search button has a minimum width covering its label in the final font.
- **Scrollbar.** `scrollbar-gutter: stable` on `html`. The report grows past a desktop viewport when its data arrives, and the new 15px scrollbar used to slide everything right-aligned. Radix's scroll lock no longer adds a matching body margin, so opening a dialog doesn't move the page either.

## Credits

Refraction technique: bilalgursen/liquid-glass (MIT) and the kube.io write-up on SVG displacement liquid glass. Interaction rules: Vercel Web Interface Guidelines, Emil Kowalski, Rauno Freiberg.

Holographic card: the idea of a pointer-tracked sheen and glare comes from simeydotme/pokemon-cards-css. That project is GPL-3.0, so none of its code or assets are used here. This card is written from scratch with Motion springs and CSS gradients. Motion references named in the brief: Telha Clarke, Lassie and CoMinVi (the shrinking hero, the expanding frame and staging). Collapsible height animation: the CSS `interpolate-size` property, with Radix's measured height as the cross-browser path.
