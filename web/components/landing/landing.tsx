"use client";

import { ArrowRight, FileSpreadsheet, ShieldCheck, Sparkles } from "lucide-react";
import { MotionConfig, cubicBezier, motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import Link from "next/link";

import { useOverclaim } from "@/components/landing/data";
import { HeroMock } from "@/components/landing/hero-mock";
import { HoloCard } from "@/components/landing/holo-card";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Pillars } from "@/components/landing/pillars";
import { Reveal } from "@/components/landing/reveal";
import { InkStatement, RotatingWord, StrikeReplace } from "@/components/landing/text-effects";
import { Button } from "@/components/ui/button";
import { BRAND_PRESETS, FONT_STACKS } from "@/lib/brand";
import { EASE } from "@/lib/motion";
import { useStill } from "@/lib/use-still";

const DEMO_HREF = "/workspace?client=lumen";

/** The marketing page is always MarketGPT-branded, whatever agency brand is saved for the workspace. */
const mg = BRAND_PRESETS.marketgpt;
const MG_SCOPE = {
  "--brand": mg.primary,
  "--brand-accent": mg.accent,
  "--radius": `${mg.radius}rem`,
  "--font-brand": FONT_STACKS[mg.font],
} as React.CSSProperties;

export function Landing() {
  return (
    <MotionConfig reducedMotion="user">
      <div style={MG_SCOPE} className="relative min-h-screen overflow-x-clip font-sans">
        <Nav />
        <Hero />
        <Problem />
        <section aria-label="Why it matters" className="mx-auto max-w-5xl px-4 pt-4 pb-20 sm:px-6 sm:pb-28">
          <InkStatement
            text="Your clients will ask where a number came from. Now every number has an answer."
            className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
          />
        </section>
        <section id="product" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-8 pb-20 sm:px-6 sm:pt-12 sm:pb-28">
          <SectionHead
            kicker="What it does"
            title="An analyst you can audit."
            body="Four pieces, each built so you can check its work: the data, the answers, the alerts and recommendations, and what your client sees."
          />
          <Pillars />
        </section>
        <section id="how" className="relative scroll-mt-20 border-y py-20 sm:py-24">
          <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(70%_60%_at_50%_50%,black,transparent)] opacity-60" />
          <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
            <SectionHead
              kicker="How it works"
              title="From messy exports to a verified sentence."
              body="The model never computes a number. It decides what to ask; deterministic SQL answers; a verifier checks the prose before anyone reads it."
            />
            <StrikeReplace
              className="-mt-4 mb-10 sm:-mt-6 sm:mb-12"
              before="Monday: three exports, one spreadsheet, a deck pasted by hand"
              after="One verified answer."
              srText="Instead of the Monday routine of three exports, one spreadsheet and a deck pasted by hand: one verified answer."
            />
            <HowItWorks />
            <Reveal className="mt-14 sm:mt-16">
              <HoloCard />
            </Reveal>
          </div>
        </section>
        <CTA />
        <Footer />
      </div>
    </MotionConfig>
  );
}

const WORD = "MarketGPT";

function Wordmark({ reveal = false }: { reveal?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span
        className="relative inline-flex size-7 items-center justify-center overflow-hidden rounded-[calc(var(--radius)*0.8)] text-xs font-bold text-white shadow-sm"
        style={{ background: "linear-gradient(135deg, var(--brand), color-mix(in oklch, var(--brand) 55%, var(--brand-accent)))" }}
      >
        M<span className="absolute inset-0 bg-gradient-to-b from-white/25 to-transparent" />
      </span>
      {reveal ? (
        // Letters rise into place on the first visit per session (`wm-play`, set before paint by
        // WORDMARK_BOOT_SCRIPT). At rest, and in the server HTML, they're simply the word.
        <span className="inline-flex overflow-hidden pb-px font-semibold tracking-tight" aria-hidden>
          {WORD.split("").map((ch, i) => (
            <span key={i} className="wm-letter" style={{ "--i": i } as React.CSSProperties}>
              {ch}
            </span>
          ))}
        </span>
      ) : (
        <span className="font-semibold tracking-tight">{WORD}</span>
      )}
    </span>
  );
}

function Nav() {
  return (
    <header className="bg-background/70 sticky top-0 z-40 border-b backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="MarketGPT home">
          <Wordmark reveal />
        </Link>
        <nav className="text-muted-foreground hidden items-center gap-6 text-sm md:flex">
          <a href="#problem" className="hover:text-foreground transition-colors">
            Problem
          </a>
          <a href="#product" className="hover:text-foreground transition-colors">
            Product
          </a>
          <a href="#how" className="hover:text-foreground transition-colors">
            How it works
          </a>
        </nav>
        <Button size="sm" asChild>
          <Link href={DEMO_HREF}>
            Open the demo <ArrowRight />
          </Link>
        </Button>
      </div>
    </header>
  );
}

const easeInOut = cubicBezier(...EASE.inOut);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The hero is fully visible in the server HTML (its h1 is the largest paint). Motion here is
 * scroll-linked and pose-to-pose: as the page scrolls through the first ~60vh, the copy recedes
 * (scale 1 → 0.94, a small lift, text fading to no less than 0.4) while the product frame below
 * grows from an inset card to full width. One thing in focus at a time. Under reduced motion
 * or `?static` both sit in their finished poses.
 */
function Hero() {
  const still = useStill();
  const { scrollY } = useScroll();
  const recede = useTransform(scrollY, (y) =>
    typeof window === "undefined" ? 0 : easeInOut(clamp01(y / (window.innerHeight * 0.6))),
  );
  const scale = useTransform(recede, [0, 1], [1, 0.94]);
  const lift = useTransform(recede, [0, 1], [0, -24]);
  const fade = useTransform(recede, [0, 1], [1, 0.4]);
  const textFade = still ? undefined : { opacity: fade };

  return (
    <section className="relative overflow-hidden">
      <div className="brand-glow pointer-events-none absolute inset-0" />
      <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(60%_55%_at_50%_0%,black,transparent)]" />
      <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-20 sm:px-6 sm:pt-24 sm:pb-28">
        {/* transform only on this wrapper: the badge inside is frosted, so no opacity here */}
        <motion.div style={still ? undefined : { scale, y: lift }} className="mx-auto max-w-3xl origin-top text-center">
          <span className="bg-background/60 text-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs backdrop-blur">
            <span className="size-1.5 rounded-full bg-[var(--brand-accent)]" />
            Concept build · synthetic data<span className="hidden sm:inline"> · every number verified</span>
          </span>
          <motion.h1 style={textFade} className="mt-6 text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
            The AI analyst for agencies that <span className="text-gradient-brand">never makes up a number.</span>
          </motion.h1>
          <motion.div style={textFade}>
            <RotatingWord
              prefix="Ask about"
              words={["spend", "ROAS", "anomalies", "pacing"]}
              className="text-foreground/80 mt-4 text-lg sm:text-xl"
            />
          </motion.div>
          <motion.p
            style={textFade}
            className="text-muted-foreground mx-auto mt-4 max-w-2xl text-base leading-relaxed text-pretty sm:text-lg"
          >
            MarketGPT unifies Meta, Google Ads and TikTok into one checked warehouse, answers questions in plain English, and
            binds every figure it writes to the SQL that produced it.
          </motion.p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" className="h-12 gap-2 px-7 text-base sm:h-13" asChild>
              <Link href={DEMO_HREF}>
                Open the demo workspace <ArrowRight />
              </Link>
            </Button>
            <Button size="lg" variant="ghost" className="text-muted-foreground h-11 px-4 text-[15px]" asChild>
              <a href="#how">
                <ShieldCheck /> How the verifier works
              </a>
            </Button>
          </div>
        </motion.div>
        <ExpandingFrame still={still} />
      </div>
    </section>
  );
}

/**
 * The product frame starts inset (scale 0.9, a softer 28px corner) and grows to full width as
 * its top travels from the bottom of the viewport to its upper third. Scroll-linked, so it's
 * interruptible and reverses on the way back up. Transform on the wrapper only: the KPI tiles
 * inside refract, and opacity or filter on an ancestor would blind their backdrop.
 */
function ExpandingFrame({ still }: { still: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.3"] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.9, 1], { ease: easeInOut });
  const radius = useTransform(scrollYProgress, [0, 1], [28, 16], { ease: easeInOut });
  return (
    <motion.div ref={ref} style={still ? undefined : { scale }} className="mt-14 origin-top sm:mt-20">
      <HeroMock radius={still ? undefined : radius} />
    </motion.div>
  );
}

// Shapes taken from the generated raw files in data/raw (values from the first rows).
const EXPORTS = [
  {
    platform: "meta",
    name: "Meta Ads",
    lines: ['"date_start": "2026-09-08",', '"spend": "19435.89",', '"actions": [{"action_type":', '  "omni_purchase", "value": "45"}]'],
    quirk: "Purchases hide inside an actions[] array, numbers arrive as strings, and “clicks” has two definitions.",
  },
  {
    platform: "google",
    name: "Google Ads",
    lines: ["segments.date,metrics.cost_micros,", "metrics.conversions", "2026-09-08,693440000,3.09", "2026-09-08,1880570000,13.60"],
    quirk: "Spend arrives in micros, and conversions are fractional under data-driven attribution.",
  },
  {
    platform: "tiktok",
    name: "TikTok Ads",
    lines: ['"dimensions": {', '  "stat_time_day": "2026-09-08 00:00:00"', '"metrics": {', '  "spend": "375.28", "conversion": "17"'],
    quirk: "Nested, paginated and stringly typed; some pulls are stamped in UTC instead of the account's own day.",
  },
];

function Problem() {
  const { data: oc } = useOverclaim();
  return (
    <section id="problem" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-6 pb-20 sm:px-6 sm:pt-10 sm:pb-24">
      <SectionHead
        kicker="The problem"
        title="Agencies drown in three platforms' exports."
        body="Every Monday, someone downloads three reports with three schemas, three attribution windows and three definitions of a conversion, then pastes them into a deck. Mistakes ship to clients. And the platforms each take credit for the same sale."
      />
      <div className="grid gap-4 md:grid-cols-3">
        {EXPORTS.map((e, i) => (
          <Reveal key={e.platform} delay={i * 0.08}>
            <div className="bg-card/60 flex h-full flex-col overflow-hidden rounded-2xl border">
              <div className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-medium">
                <FileSpreadsheet className="size-4" style={{ color: `var(--series-${e.platform})` }} />
                {e.name} export
              </div>
              <pre className="text-muted-foreground bg-background/50 overflow-x-auto px-4 py-3 font-mono text-[11px] leading-relaxed">
                {e.lines.join("\n")}
              </pre>
              <p className="border-t px-4 py-3 text-sm leading-relaxed">{e.quirk}</p>
            </div>
          </Reveal>
        ))}
      </div>
      <Reveal>
        <div className="bg-card/60 mt-4 flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="tabular text-4xl font-semibold tracking-tight sm:text-5xl">
            {oc ? `${Math.round(oc.ratio * 100)}%` : "–"}
          </div>
          <div className="text-sm leading-relaxed">
            <span className="font-medium">of real orders, claimed by the platforms combined.</span>{" "}
            <span className="text-muted-foreground">
              Measured on the demo client by reconciling platform-attributed conversions against first-party orders
              {oc ? ` over ${oc.weeks} weeks` : ""}. Overlapping attribution windows mean the sum of platform reports overstates
              reality, so MarketGPT shows both side by side.
            </span>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function SectionHead({ kicker, title, body }: { kicker: string; title: string; body: string }) {
  return (
    <Reveal className="mb-10 max-w-2xl sm:mb-12">
      <div className="text-xs font-medium tracking-wide text-[var(--brand)] uppercase">{kicker}</div>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      <p className="text-muted-foreground mt-3 text-base leading-relaxed text-pretty">{body}</p>
    </Reveal>
  );
}

function CTA() {
  return (
    <section className="relative overflow-hidden px-4 py-24 sm:px-6 sm:py-32">
      <div className="brand-glow pointer-events-none absolute inset-0 rotate-180 opacity-80" />
      <Reveal className="relative mx-auto max-w-2xl text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">See it on real-looking data.</h2>
        <p className="text-muted-foreground mx-auto mt-4 max-w-xl text-base leading-relaxed">
          Four synthetic clients (an Indian D2C brand and café chain, UK/US streetwear, US B2B SaaS): 90 days of messy
          exports, injected anomalies and known response curves. Click any number to see where it came from.
        </p>
        <div className="mt-8 flex justify-center">
          <Button size="lg" className="h-12 gap-2 px-7 text-base sm:h-13" asChild>
            <Link href={DEMO_HREF}>
              Open the demo workspace <ArrowRight />
            </Link>
          </Button>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t">
      <div className="text-muted-foreground mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-3">
          <Wordmark />
        </div>
        <p className="text-xs">MarketGPT concept build · synthetic data · not affiliated with YPoint Combinator</p>
        <span className="inline-flex items-center gap-1.5 text-xs">
          <Sparkles className="size-3.5" aria-hidden /> Built in one day, AI-assisted
        </span>
      </div>
    </footer>
  );
}
