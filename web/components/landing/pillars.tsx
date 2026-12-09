"use client";

import { BellRing, Bot, CircleAlert, CircleCheck, Database, Info, Layers, Palette, Scale, ShieldCheck, TriangleAlert } from "lucide-react";

import { useDq, useEvals } from "@/components/landing/data";
import { Reveal } from "@/components/landing/reveal";
import { BRAND_PRESETS } from "@/lib/brand";
import { formatDate } from "@/lib/format";

export function Pillars() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Reveal>
        <Pillar
          icon={Layers}
          kicker="Unified data"
          title="Three exports in, one trusted schema out, with the cleaning on show."
          body="Header fingerprinting detects the platform, a mapper handles unknown CSVs, and per-platform normalisers fix micros, string numbers, time zones and currencies. A data-quality layer runs on every load and tells you what it changed."
        >
          <DqVisual />
        </Pillar>
      </Reveal>
      <Reveal delay={0.08}>
        <Pillar
          icon={Bot}
          kicker="Grounded copilot"
          title="It shows its SQL, binds every number to a fact, and a second check verifies it."
          body="The model chooses what to ask the semantic layer; the database does every calculation. Numbers in the prose are placeholders filled from query results, then an independent verifier re-extracts each one and matches it to the warehouse."
        >
          <VerifierVisual />
        </Pillar>
      </Reveal>
      <Reveal>
        <Pillar
          icon={Scale}
          kicker="Alerts and budget advisor"
          title="Anomaly alerts and budget moves, scored against ground truth."
          body="The synthetic data has labelled anomalies and known response curves, so the engines can be graded, not just demoed. The advisor fits diminishing-returns curves, shrinks noisy fits toward a prior, and says when to hold and test instead."
        >
          <EvalVisual />
        </Pillar>
      </Reveal>
      <Reveal delay={0.08}>
        <Pillar
          icon={Palette}
          kicker="White-label"
          title="Your agency's brand, and a read-only portal for every client."
          body="Set a name, logo, colours, corners and typeface once; the workspace, the client portal and the printable weekly report all re-skin instantly. Portal links are signed per client and show only that client's numbers."
        >
          <BrandVisual />
        </Pillar>
      </Reveal>
    </div>
  );
}

function Pillar({
  icon: Icon,
  kicker,
  title,
  body,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  kicker: string;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-card/60 group relative flex h-full flex-col overflow-hidden rounded-2xl border p-5 transition-colors hover:border-[color-mix(in_oklch,var(--brand)_35%,var(--border))] sm:p-6">
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--brand)]">
        <span className="flex size-6 items-center justify-center rounded-md bg-[color-mix(in_oklch,var(--brand)_16%,transparent)]">
          <Icon className="size-3.5" />
        </span>
        {kicker}
      </div>
      <h3 className="mt-3 text-lg leading-snug font-semibold tracking-tight text-balance">{title}</h3>
      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{body}</p>
      <div className="mt-5 flex-1">{children}</div>
    </div>
  );
}

function DqVisual() {
  const { data } = useDq();
  const sev = {
    error: { Icon: CircleAlert, color: "var(--critical)", label: "error" },
    warn: { Icon: TriangleAlert, color: "var(--warning)", label: "warning" },
    info: { Icon: Info, color: "var(--muted-foreground)", label: "info" },
  } as const;
  const shown = (data?.checks ?? []).filter((c) => c.failed_rows > 0).slice(0, 3);
  return (
    <div className="bg-background/60 rounded-xl border text-xs">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-2">
        <span className="flex items-center gap-1.5 font-medium">
          <ShieldCheck className="size-3.5 text-[var(--good-text)]" /> Data quality · Lumen Skincare
        </span>
        {data && (
          <span className="text-muted-foreground tabular ml-auto">
            {data.summary.passing}/{data.summary.checks} passing · {data.summary.warnings} warnings · {data.summary.errors} errors
          </span>
        )}
      </div>
      <ul className="divide-y">
        {(shown.length ? shown : [null, null, null]).map((c, i) => {
          if (!c) return <li key={i} className="bg-muted/40 m-2 h-8 animate-pulse rounded" />;
          const s = sev[(c.severity as keyof typeof sev) ?? "info"] ?? sev.info;
          return (
            <li key={i} className="flex items-start gap-2 px-3 py-2">
              <s.Icon className="mt-0.5 size-3.5 shrink-0" style={{ color: s.color }} aria-label={s.label} />
              <div className="min-w-0">
                <div className="font-mono text-[11px]">
                  {c.check_name}
                  {c.platform && <span className="text-muted-foreground"> · {c.platform}</span>}
                  <span className="text-muted-foreground"> · {c.failed_rows} rows</span>
                </div>
                {c.details?.resolution && <div className="text-muted-foreground line-clamp-1">{c.details.resolution}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function VerifierVisual() {
  return (
    <div className="bg-background/60 rounded-xl border p-3 text-xs">
      <div className="text-muted-foreground mb-2 font-mono text-[10.5px]">model output (template)</div>
      <p className="font-mono text-[11px] leading-relaxed">
        CPA on Meta rose <span className="text-[var(--brand)]">{"{{fact:alert1.delta_pct}}"}</span> while CVR fell{" "}
        <span className="text-[var(--brand)]">{"{{fact:alert1.cvr.delta_pct}}"}</span>.
      </p>
      <div className="text-muted-foreground my-2 flex items-center gap-2 text-[10.5px]">
        <span className="h-px flex-1 bg-[var(--border)]" /> rendered from SQL results, then re-checked <span className="h-px flex-1 bg-[var(--border)]" />
      </div>
      <p className="text-sm leading-relaxed">
        CPA on Meta rose <Chip>+38.0%</Chip> while CVR fell <Chip>−27.6%</Chip>.
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklch,var(--good)_14%,transparent)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--good-text)]">
          <CircleCheck className="size-3" /> Verified · 2 of 2 numbers matched
        </span>
        <span className="text-muted-foreground inline-flex items-center gap-1 text-[10.5px]">
          <Database className="size-3" /> click any number for its query
        </span>
      </div>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="tabular rounded-[0.3em] bg-[color-mix(in_oklch,var(--brand)_14%,transparent)] px-[0.22em] font-semibold shadow-[inset_0_-1.5px_0_color-mix(in_oklch,var(--brand)_70%,transparent)]">
      {children}
    </span>
  );
}

function EvalVisual() {
  const { data } = useEvals();
  if (!data) return <div className="bg-muted/40 h-40 animate-pulse rounded-xl" />;
  const a = data.anomaly;
  const v = data.advisor;
  return (
    <div className="bg-background/60 rounded-xl border text-xs">
      <div className="text-muted-foreground flex items-center justify-between gap-2 border-b px-3 py-2">
        <span className="text-foreground flex items-center gap-1.5 font-medium">
          <CircleCheck className="size-3.5 text-[var(--good-text)]" /> Measured
        </span>
        <span>
          eval run {formatDate(data.timestamp.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}
          {!data.live && " (last recorded)"}
        </span>
      </div>
      <div className="grid grid-cols-2 divide-x">
        <div className="p-3">
          <div className="text-muted-foreground flex items-center gap-1.5">
            <BellRing className="size-3.5" /> Anomaly engine
          </div>
          <div className="tabular mt-1 text-2xl font-semibold">{a.f1.toFixed(2)}</div>
          <div className="text-muted-foreground">F1 on labelled anomalies</div>
          <Bar label="Recall" v={a.recall} note={`${a.detected}/${a.labelled} found`} />
          <Bar label="Precision" v={a.precision} note={`${a.alerts} alerts`} />
        </div>
        <div className="p-3">
          <div className="text-muted-foreground flex items-center gap-1.5">
            <Scale className="size-3.5" /> Budget advisor
          </div>
          <div className="tabular mt-1 text-2xl font-semibold">{v.mae.toFixed(3)}</div>
          <div className="text-muted-foreground">elasticity error (was {v.maeUnpooled.toFixed(3)} unpooled)</div>
          <Bar label="CI coverage" v={v.ciCoverage} note={`${v.fits} curves`} />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-muted-foreground">Harmful moves</span>
            <span className="tabular font-semibold">{v.harmful}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Bar({ label, v, note }: { label: string; v: number; note: string }) {
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular font-semibold">{Math.round(v * 100)}%</span>
      </div>
      <div className="bg-muted mt-1 h-1 overflow-hidden rounded-full">
        <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${v * 100}%` }} />
      </div>
      <div className="text-muted-foreground mt-0.5 text-[10px]">{note}</div>
    </div>
  );
}

function BrandVisual() {
  return (
    <div className="grid grid-cols-3 gap-2">
      {Object.values(BRAND_PRESETS).map((p) => (
        <div key={p.agencyName} className="bg-background/60 overflow-hidden rounded-xl border" style={{ borderRadius: `${p.radius}rem` }}>
          <div
            className="h-10"
            style={{ background: `linear-gradient(135deg, ${p.primary}, color-mix(in oklch, ${p.primary} 50%, ${p.accent}) 60%, ${p.accent})` }}
          />
          <div className="space-y-1.5 p-2.5">
            <div className="truncate text-[11px] font-semibold">{p.agencyName}</div>
            <div className="bg-muted h-1.5 w-4/5 rounded-full" />
            <div className="bg-muted h-1.5 w-3/5 rounded-full" />
            <div
              className="mt-2 inline-flex h-5 items-center px-2 text-[9px] font-medium text-white"
              style={{ background: p.primary, borderRadius: `${p.radius * 0.6}rem` }}
            >
              Client portal
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
