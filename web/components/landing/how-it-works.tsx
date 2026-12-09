import { ArrowRight, Bot, Database, FileInput, LayoutDashboard, ShieldCheck, Wand2 } from "lucide-react";

import { Reveal } from "@/components/landing/reveal";

const STEPS = [
  { icon: FileInput, title: "Raw exports", body: "Meta, Google Ads and TikTok in their native formats, or any CSV", tags: ["actions[]", "cost_micros", "stat_time_day"] },
  { icon: Wand2, title: "Normalise + DQ", body: "Detect the source, map columns, fix types, time zones and FX, then run checks", tags: ["mapper", "DQ checks"] },
  { icon: Database, title: "Warehouse", body: "DuckDB fact tables and a semantic layer that compiles metrics to SQL", tags: ["metrics.yml", "ratios of sums"] },
  { icon: Bot, title: "AI layer", body: "The LLM picks what to ask; tools run the SQL. Copilot, alerts, report, advisor", tags: ["tool use", "fact ids"] },
  { icon: ShieldCheck, title: "Verifier", body: "Every number in the prose re-extracted and matched to a query result", tags: ["±0.5%", "✓ / ⚠"] },
  { icon: LayoutDashboard, title: "Delivered", body: "Agency workspace, client portal and a printable weekly report", tags: ["white-label"] },
];

export function HowItWorks() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:gap-0">
      {STEPS.map((s, i) => (
        <Reveal key={s.title} delay={i * 0.06} className="relative">
          <div className="bg-card/60 relative flex h-full flex-col rounded-xl border p-4 lg:mx-1.5">
            <div className="flex items-center justify-between">
              <span className="flex size-8 items-center justify-center rounded-lg bg-[color-mix(in_oklch,var(--brand)_14%,transparent)] text-[var(--brand)]">
                <s.icon className="size-4" />
              </span>
              <span className="text-muted-foreground tabular font-mono text-[11px]">0{i + 1}</span>
            </div>
            <h3 className="mt-3 text-sm font-semibold">{s.title}</h3>
            <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{s.body}</p>
            <div className="mt-auto flex flex-wrap gap-1 pt-3">
              {s.tags.map((t) => (
                <span key={t} className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-mono text-[10px]">
                  {t}
                </span>
              ))}
            </div>
          </div>
          {i < STEPS.length - 1 && (
            <ArrowRight
              className="text-muted-foreground/60 absolute top-1/2 -right-2 z-10 hidden size-3.5 -translate-y-1/2 lg:block"
              aria-hidden
            />
          )}
        </Reveal>
      ))}
    </div>
  );
}
