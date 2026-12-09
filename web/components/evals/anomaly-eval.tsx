"use client";

import { SectionTitle } from "@/components/app/page-header";
import { PlatformIcon } from "@/components/app/platform-icon";
import { StatusBadge } from "@/components/dq/status";
import { CLIENT_NAME, pct, type AnomalyEval } from "@/components/evals/types";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate, PLATFORM_LABEL } from "@/lib/format";

const TYPE_LABEL: Record<string, [string, string]> = {
  cpa_spike_pixel_break: ["CPA spike", "pixel break"],
  spend_spike_budget_cap_removed: ["Spend spike", "budget cap removed"],
  ctr_decay_creative_fatigue: ["CTR decay", "creative fatigue"],
  conversions_zero_tracking_outage: ["Zero conversions", "tracking outage"],
  cpm_spike_auction_pressure: ["CPM spike", "auction pressure"],
  roas_lift_new_pmax_creative: ["ROAS lift", "new PMax creative"],
};

function typeLabel(t: string): [string, string] {
  if (TYPE_LABEL[t]) return TYPE_LABEL[t];
  const s = t.replace(/_/g, " ");
  return [s.charAt(0).toUpperCase() + s.slice(1), ""];
}

/** "cpa 2026-11-29..2026-12-04 z=9.2" or "kora/tiktok conversions 2026-10-30..2026-11-04 z=4.85" */
function parseAlert(s: string) {
  const m = s.match(/^(?:(\w+)\/(\w+)\s+)?(\w+)\s+(\d{4}-\d{2}-\d{2})(?:\.\.(\d{4}-\d{2}-\d{2}))?(?:\s+z=(-?[\d.]+))?/);
  if (!m) return { raw: s };
  return { client: m[1], platform: m[2], metric: m[3], start: m[4], end: m[5], z: m[6] ? Number(m[6]) : undefined };
}

function windowText(start?: string, end?: string) {
  if (!start) return "";
  if (!end || end === start) return formatDate(start);
  return `${formatDate(start)} – ${formatDate(end)}`;
}

function AlertChip({ s, showWho }: { s: string; showWho?: boolean }) {
  const a = parseAlert(s);
  if ("raw" in a) return <span className="bg-muted/60 rounded-md border px-1.5 py-0.5 font-mono text-[11px]">{a.raw}</span>;
  return (
    <span className="bg-muted/50 inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[11px]">
      {showWho && a.platform && <PlatformIcon platform={a.platform} className="size-3.5 text-[8px]" />}
      {showWho && a.client && <span className="font-medium">{CLIENT_NAME[a.client] ?? a.client}</span>}
      <span className="font-mono font-medium uppercase">{a.metric}</span>
      <span className="text-muted-foreground">{windowText(a.start, a.end)}</span>
      {a.z !== undefined && <span className="tabular text-muted-foreground font-mono">z={a.z > 0 ? "+" : ""}{a.z.toFixed(1)}</span>}
    </span>
  );
}

export function AnomalyEvalCard({ data }: { data: AnomalyEval }) {
  const hits = data.per_anomaly.filter((a) => a.detected).length;
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <SectionTitle
          hint={`Robust-z detector vs ${data.labelled} injected, labelled anomalies (overlap matching) · ${data.alerts} alerts raised in total`}
          right={<StatusBadge className="hidden sm:inline-flex" tone={hits === data.per_anomaly.length ? "pass" : "miss"} label={`${hits}/${data.per_anomaly.length} detected`} />}
        >
          Anomaly detection
        </SectionTitle>

        <div className="mb-4 grid grid-cols-3 gap-2">
          {[
            { k: "Precision", v: data.precision, hint: "alerts that matched a label" },
            { k: "Recall", v: data.recall, hint: "labels that were caught" },
            { k: "F1", v: data.f1, hint: "harmonic mean" },
          ].map((m) => (
            <div key={m.k} className="rounded-lg border px-3 py-2.5">
              <div className="text-muted-foreground text-[11px] font-medium">{m.k}</div>
              <div className="tabular text-xl font-semibold tracking-tight">{pct(m.v)}</div>
              <div className="bg-muted mt-1.5 h-1 overflow-hidden rounded-full">
                <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${m.v * 100}%` }} />
              </div>
              <div className="text-muted-foreground mt-1 hidden text-[10px] sm:block">{m.hint}</div>
            </div>
          ))}
        </div>

        <div className="divide-y overflow-hidden rounded-lg border">
          {data.per_anomaly.map((a) => {
            const [what, why] = typeLabel(a.type);
            const [ws, we] = a.window.split("..");
            return (
              <div key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 sm:grid-cols-[92px_minmax(0,1fr)_minmax(0,1.3fr)] sm:items-center">
                <StatusBadge tone={a.detected ? "pass" : "miss"} label={a.detected ? "Detected" : "Missed"} />
                <div className="min-w-0">
                  <div className="text-sm leading-snug">
                    <span className="text-muted-foreground mr-1.5 font-mono text-[11px]">{a.id}</span>
                    <span className="font-medium">{what}</span>
                    {why && <span className="text-muted-foreground"> · {why}</span>}
                  </div>
                  <div className="text-muted-foreground mt-0.5 flex items-start gap-1.5 text-xs">
                    <PlatformIcon platform={a.platform} className="mt-px size-3.5 text-[8px]" />
                    {CLIENT_NAME[a.client_id] ?? a.client_id} · {PLATFORM_LABEL[a.platform] ?? a.platform} · labelled {windowText(ws, we)}
                  </div>
                </div>
                <div className="col-span-2 flex flex-wrap gap-1 sm:col-span-1 sm:justify-end">
                  {a.alerts.length ? a.alerts.map((s) => <AlertChip key={s} s={s} />) : <span className="text-muted-foreground text-xs">No alert overlapped the window</span>}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium">Unmatched alerts</span>
              <span className="tabular text-muted-foreground text-xs">{data.unmatched_alerts.length}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {data.unmatched_alerts.length ? data.unmatched_alerts.map((s) => <AlertChip key={s} s={s} showWho />) : <span className="text-muted-foreground text-xs">None</span>}
            </div>
            {data.note && <p className="text-muted-foreground mt-2 text-[11px] leading-relaxed">{data.note}</p>}
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium">Explained by data quality</span>
              <span className="tabular text-muted-foreground text-xs">{data.explained_by_data_quality.length}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {data.explained_by_data_quality.length ? (
                data.explained_by_data_quality.map((s) => <AlertChip key={s} s={s} showWho />)
              ) : (
                <span className="text-muted-foreground text-xs">None</span>
              )}
            </div>
            <p className="text-muted-foreground mt-2 text-[11px] leading-relaxed">
              Alerts the product itself attributes to an ingestion issue (for example a missed pull). They are labelled as data problems, so they are not counted as false alarms.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
