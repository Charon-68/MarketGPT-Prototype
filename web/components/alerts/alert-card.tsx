"use client";

import { Activity, ArrowRight, Bot, CalendarRange, DatabaseZap, Sparkles, TrendingUp } from "lucide-react";
import { motion } from "motion/react";

import { PlatformIcon } from "@/components/app/platform-icon";
import { ScopedLink } from "@/components/app/scoped-link";
import { DeltaPill } from "@/components/kpi/kpi-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDate, formatMoney, PLATFORM_LABEL } from "@/lib/format";
import { EASE, EASE_IN } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { AlertChart } from "./alert-chart";
import { DRIVER_LABEL, formatValue, METRIC_FORMAT, RenderedFacts } from "./facts";
import { SEVERITY, SeverityBadge } from "./severity";
import type { Alert } from "./types";

export function alertQuestion(a: Alert) {
  const verb = a.direction === "up" ? "rise" : "fall";
  const when = a.start === a.end ? `on ${formatDate(a.start)}` : `between ${formatDate(a.start)} and ${formatDate(a.end)}`;
  return `Why did ${a.metric_label} ${verb} on ${PLATFORM_LABEL[a.platform] ?? a.platform} ${when}?`;
}

function windowLabel(a: Alert) {
  if (a.start === a.end) return formatDate(a.start, { weekday: "short", day: "numeric", month: "short" });
  return `${formatDate(a.start)} – ${formatDate(a.end)}`;
}

/** good_direction that makes the shared DeltaPill colour this move the way the engine judged it. */
function goodDirection(a: Alert) {
  if (a.tone === "neutral") return "neutral";
  return (a.tone === "good") === (a.direction === "up") ? "up" : "down";
}

export function AlertCard({
  alert: a,
  showClient,
  index,
  ref,
}: {
  alert: Alert;
  showClient: boolean;
  index: number;
  ref?: React.Ref<HTMLDivElement>;
}) {
  const platform = PLATFORM_LABEL[a.platform] ?? a.platform;
  const KindIcon = a.kind === "shift" ? TrendingUp : Activity;
  const stake = a.money_at_stake ?? 0;
  const stakeLabel =
    a.metric === "spend" ? (a.direction === "up" ? "Extra spend vs baseline" : "Underspend vs baseline") : a.tone === "good" ? "Upside vs baseline" : "Money at stake";

  return (
    // Object constancy: when the severity filter changes, cards that stay slide to their new
    // places (layout="position"); cards that go leave fast with ease-in.
    <motion.div
      ref={ref}
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12, ease: EASE_IN } }}
      transition={{ delay: Math.min(index, 8) * 0.035, duration: 0.25, layout: { duration: 0.3, ease: EASE.out } }}
    >
      <Card className={cn("glass-specular relative gap-0 py-0", a.expected && "bg-card/60")} aria-labelledby={`alert-${a.id}-title`}>
        <div className="relative flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
          <span className="absolute inset-y-0 left-0 w-0.5" style={{ background: SEVERITY[a.severity]?.color }} aria-hidden />
          <SeverityBadge severity={a.severity} />
          <span className="text-foreground inline-flex items-center gap-1.5 text-xs font-medium">
            <PlatformIcon platform={a.platform} />
            {platform}
          </span>
          <span className="text-muted-foreground text-xs">·</span>
          <span className="text-xs font-medium">{a.metric_label}</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="text-muted-foreground focus-visible:ring-ring/50 inline-flex h-5 items-center gap-1 rounded-full border px-1.5 text-[11px] outline-none focus-visible:ring-2">
                <KindIcon className="size-3" aria-hidden />
                {a.kind === "shift" ? "Shift" : "Spike"}
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-60">
              {a.kind === "shift" ? "A sustained level change over several days, not a one-day blip." : "A sharp short-lived move on one or a few days."}
            </TooltipContent>
          </Tooltip>
          {a.expected && a.event && (
            <span className="text-muted-foreground inline-flex h-5 items-center gap-1 rounded-full border border-dashed px-1.5 text-[11px]">
              <CalendarRange className="size-3" aria-hidden /> {a.event}
            </span>
          )}
          <span className="text-muted-foreground ml-auto inline-flex items-center gap-1.5 text-xs">
            {showClient && <span className="text-foreground/80 font-medium">{a.client_name} ·</span>}
            <span className="tabular">{windowLabel(a)}</span>
            <span className="hidden sm:inline">
              · {a.days} day{a.days === 1 ? "" : "s"}
            </span>
          </span>
        </div>

        <div className="grid gap-x-6 gap-y-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="min-w-0 space-y-3.5">
            <div>
              <h3 id={`alert-${a.id}-title`} className="text-[15px] leading-snug font-semibold">
                {a.metric_label} {a.direction === "up" ? "rose" : "fell"} on {platform}
                {a.expected && <span className="text-muted-foreground font-normal"> during {a.event ?? "a planned promotion"}</span>}
              </h3>
              <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
                <div>
                  <div className="text-muted-foreground text-[11px]">{a.metric === "spend" || a.metric === "conversions" ? "Per day, alert window" : "Alert window"}</div>
                  <div className="flex items-baseline gap-2">
                    <span className="tabular text-xl font-semibold tracking-tight">{formatValue(a.value, a.format, a.currency)}</span>
                    <DeltaPill delta={a.delta_pct} goodDirection={goodDirection(a)} />
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground text-[11px]">28-day baseline</div>
                  <div className="tabular text-muted-foreground text-base font-medium">{formatValue(a.baseline, a.format, a.currency)}</div>
                </div>
                {stake > 0 && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div tabIndex={0} className="focus-visible:ring-ring/50 rounded-md outline-none focus-visible:ring-2">
                        <div className="text-muted-foreground text-[11px] underline decoration-dotted underline-offset-2">{stakeLabel}</div>
                        <div className="tabular text-base font-medium">{formatMoney(stake, a.currency, { compact: true })}</div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-64">
                      {formatValue(stake, "currency", a.currency)} over the {a.days}-day window, versus what the baseline rate would have produced. Robust z-score {a.z_max.toFixed(1)}.
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>

            <p className="text-muted-foreground text-sm leading-relaxed">
              <RenderedFacts template={a.summary} alert={a} />
            </p>

            {a.drivers.length > 0 && <Drivers alert={a} />}
          </div>

          <div className="min-w-0">
            <AlertChart alert={a} />
            <div className="text-muted-foreground mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3 rounded" style={{ background: `var(--series-${a.platform})` }} aria-hidden />
                {a.metric_label}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="border-muted-foreground inline-block w-3 border-t border-dashed" aria-hidden />
                Baseline
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-[2px] border" style={{ background: `color-mix(in oklch, ${SEVERITY[a.severity]?.color} 18%, transparent)` }} aria-hidden />
                Flagged window
              </span>
            </div>
          </div>
        </div>

        {(a.data_issue || a.explanation) && (
          <div className="space-y-2.5 px-4 pb-4">
            {a.data_issue && (
              <div className="flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/35 bg-[color-mix(in_oklch,var(--warning)_8%,transparent)] px-3 py-2.5 text-sm" role="note">
                <DatabaseZap className="mt-0.5 size-4 shrink-0 text-[var(--warning)]" aria-hidden />
                <div>
                  <span className="font-medium">Possible data issue.</span> <span className="text-muted-foreground">{a.data_issue}</span>
                </div>
              </div>
            )}
            {a.explanation && (
              <div className="bg-muted/40 flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm">
                <Sparkles className="text-brand mt-0.5 size-4 shrink-0" aria-hidden />
                <div className="min-w-0">
                  <span className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">AI explanation</span>
                  <p className="mt-0.5 leading-relaxed">{a.explanation.text}</p>
                  {a.explanation.next_check && <p className="text-muted-foreground mt-1 text-xs">Next check: {a.explanation.next_check}</p>}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="bg-muted/20 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2">
          <span className="text-muted-foreground tabular text-[11px]">
            Robust z {a.z_max > 0 ? "+" : ""}
            {a.z_max.toFixed(1)} vs weekday-adjusted 28-day median
          </span>
          <Button variant="ghost" size="sm" asChild>
            <ScopedLink href={`/workspace/copilot?client=${a.client_id}&q=${encodeURIComponent(alertQuestion(a))}`} aria-label={`Ask the copilot: ${alertQuestion(a)}`}>
              <Bot /> Ask copilot <ArrowRight className="opacity-60" />
            </ScopedLink>
          </Button>
        </div>
      </Card>
    </motion.div>
  );
}

function Drivers({ alert: a }: { alert: Alert }) {
  const max = Math.max(0.1, ...a.drivers.map((d) => Math.abs(d.delta_pct ?? 0)));
  return (
    <div>
      <div className="text-muted-foreground mb-1.5 text-[11px] font-medium tracking-wide uppercase">What moved it</div>
      <ul className="space-y-1.5">
        {a.drivers.map((d) => {
          const delta = d.delta_pct ?? 0;
          const main = d.metric === a.main_driver && Math.abs(delta) >= 0.1;
          const steady = Math.abs(delta) < 0.1;
          const w = `${Math.min(100, (Math.abs(delta) / max) * 100) / 2}%`;
          const fmt = METRIC_FORMAT[d.metric] ?? "number";
          return (
            <li key={d.metric} className="grid grid-cols-[6.5rem_minmax(0,1fr)_4rem] items-center gap-3 text-xs sm:grid-cols-[8rem_minmax(0,1fr)_4.5rem]">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className={cn("truncate", main ? "text-foreground font-medium" : "text-muted-foreground")}>
                  {DRIVER_LABEL[d.metric] ?? d.metric}
                  {d.per_day && <span className="text-muted-foreground font-normal">/day</span>}
                </span>
              </span>
              <span className="relative h-4" aria-hidden>
                <span className="bg-border absolute inset-y-0 left-1/2 w-px" />
                <span
                  className={cn("absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full", main ? "bg-foreground/70" : "bg-muted-foreground/45")}
                  style={delta >= 0 ? { left: "50%", width: w } : { right: "50%", width: w }}
                />
              </span>
              <span className={cn("tabular text-right", main ? "text-foreground font-medium" : "text-muted-foreground")}>
                {formatValue(delta, "pct_delta")}
              </span>
              <span className="sr-only">
                {DRIVER_LABEL[d.metric]}: {formatValue(d.baseline, fmt, a.currency)} baseline to {formatValue(d.value, fmt, a.currency)}
                {main ? ", main driver" : steady ? ", steady" : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground mt-1.5 text-[11px]">
        {a.drivers
          .map((d) => `${DRIVER_LABEL[d.metric] ?? d.metric} ${formatValue(d.baseline, METRIC_FORMAT[d.metric] ?? "number", a.currency)} → ${formatValue(d.value, METRIC_FORMAT[d.metric] ?? "number", a.currency)}`)
          .join(" · ")}
      </p>
    </div>
  );
}
