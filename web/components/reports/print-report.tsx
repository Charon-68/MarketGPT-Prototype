"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, CircleCheck, Minus, Printer, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { BrandMark, BrandName } from "@/components/brand/logo";
import { FactMarkdown, factSource, formatFact } from "@/components/reports/fact-markdown";
import { delta, kpisFor, type Report, type ReportSection } from "@/components/reports/types";
import { apiGet, qs } from "@/lib/api";
import { deltaTone, formatDate, formatDelta, formatMetric, formatRange, PLATFORM_LABEL } from "@/lib/format";
import { PrintCopilotAdditions } from "@/components/reports/copilot-additions";

/**
 * Print theme: white paper whatever the app theme is. Tokens are re-pointed at light
 * values on this subtree only; the brand variables (set on <html>) flow through.
 */
const PAPER: React.CSSProperties & Record<`--${string}`, string> = {
  colorScheme: "light",
  "--background": "#ffffff",
  "--foreground": "#16161d",
  "--card": "#ffffff",
  "--muted": "#f4f4f6",
  "--muted-foreground": "#5f6170",
  "--border": "#e4e4ea",
  "--good": "#0a8f1f",
  "--good-text": "#006c10",
  "--warning": "#b77b00",
  "--serious": "#c2581f",
  "--critical": "#c22f30",
  "--series-meta": "#257de0",
  "--series-google": "#f47230",
  "--series-tiktok": "#00b894",
};

const PRINT_CSS = `
@page { size: A4; margin: 14mm 14mm 16mm; }
@media print {
  html, body { background: #fff !important; }
  .print-sheet { box-shadow: none !important; margin: 0 !important; padding: 0 !important; max-width: none !important; border: 0 !important; }
  .print-shell { background: #fff !important; padding: 0 !important; }
  .avoid-break { break-inside: avoid; }
  a { color: inherit; text-decoration: none; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

export function PrintReport() {
  const params = useParams<{ client: string }>();
  const client = params.client;
  const { data, error, isLoading } = useQuery({
    queryKey: ["report", client],
    queryFn: () => apiGet<Report>(`/api/report${qs({ client })}`),
  });

  return (
    <div style={PAPER} className="print-shell min-h-screen bg-[#ececf0] px-3 py-6 text-[var(--foreground)] sm:px-6 sm:py-10">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3">
        <Link
          href={`/workspace/reports?client=${client}`}
          className="inline-flex items-center gap-1.5 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          <ArrowLeft className="size-4" /> Back to workspace
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={!data}
          className="inline-flex h-9 items-center gap-2 rounded-[var(--radius)] bg-[var(--brand)] px-4 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Printer className="size-4" /> Print / save as PDF
        </button>
      </div>

      <article className="print-sheet mx-auto max-w-[210mm] rounded-sm border border-[var(--border)] bg-white p-6 shadow-xl sm:p-[14mm]">
        {error ? (
          <p className="py-20 text-center text-sm text-[var(--muted-foreground)]">Could not load this report: {(error as Error).message}</p>
        ) : isLoading || !data ? (
          <div className="space-y-4 py-4">
            {[60, 90, 40, 75, 55].map((w, i) => (
              <div key={i} className="h-5 animate-pulse rounded bg-[var(--muted)]" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : (
          <PrintBody report={data} />
        )}
      </article>
    </div>
  );
}

function PrintBody({ report }: { report: Report }) {
  const ccy = report.currency;
  const { hasRevenue, defs } = kpisFor(report);
  const all: ReportSection[] = [report.headline, ...report.highlights, ...report.concerns, ...report.next_steps];
  const used = [...new Set(all.flatMap((s) => s.fact_ids))].filter((id) => report.facts[id]);
  const notes = Object.fromEntries(used.map((id, i) => [id, i + 1]));
  const v = report.verification;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="text-[13px] leading-relaxed">
      {/* Letterhead */}
      <header className="flex items-start justify-between gap-6 border-b-2 pb-5" style={{ borderColor: "var(--brand)" }}>
        <div className="flex items-center gap-3">
          <BrandMark size={36} />
          <div>
            <BrandName className="text-base" />
            <div className="text-[11px] text-[var(--muted-foreground)]">Performance marketing report</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-medium tracking-wide text-[var(--muted-foreground)] uppercase">Weekly report</div>
          <div className="text-base font-semibold">{report.client.name}</div>
          <div className="text-[11px] text-[var(--muted-foreground)]">
            Week of {formatRange(report.range)}
            {report.compare_range && <> · vs {formatRange(report.compare_range)}</>}
          </div>
        </div>
      </header>

      {/* Headline */}
      <section className="avoid-break mt-6">
        <FactMarkdown
          markdown={report.headline.markdown}
          facts={report.facts}
          currency={ccy}
          variant="plain"
          footnotes={notes}
          marker="static"
          className="text-[22px] leading-snug font-semibold tracking-tight text-balance"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
          <span className="inline-flex items-center gap-1" style={{ color: v.status === "verified" ? "var(--good-text)" : "var(--warning)" }}>
            {v.status === "verified" ? <CircleCheck className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
            {v.status === "verified" ? "Verified" : "Flagged"}: {v.checked} numbers checked against the data warehouse
          </span>
          <span>·</span>
          <span>{report.mode === "ai" ? `AI-written (prompt ${report.prompt_version}), numbers filled from SQL` : "Template-written, no AI"}</span>
        </div>
      </section>

      {/* KPIs */}
      <section className="avoid-break mt-6 grid grid-cols-2 gap-px sm:grid-cols-3 overflow-hidden rounded-[var(--radius)] border bg-[var(--border)]">
        {defs.map((d) => {
          const dl = delta(report.kpis[d.key], report.kpis[`${d.key}__prev`]);
          return (
            <div key={d.key} className="bg-white px-3.5 py-3">
              <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{d.label}</div>
              <div className="tabular mt-0.5 text-lg font-semibold tracking-tight">{formatMetric(report.kpis[d.key], d.format, ccy)}</div>
              <PrintDelta delta={dl} good={d.good} />
            </div>
          );
        })}
      </section>

      {/* Narrative */}
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <PrintSection title="Highlights" items={report.highlights} report={report} notes={notes} accent="var(--good-text)" />
        <PrintSection title="Concerns" items={report.concerns} report={report} notes={notes} accent="var(--serious)" />
      </div>
      <div className="mt-6">
        <PrintSection title="Recommended next steps" items={report.next_steps} report={report} notes={notes} accent="var(--brand)" numbered />
      </div>

      <PrintCopilotAdditions client={report.client.client_id} currency={ccy} />

      {/* Platforms */}
      <section className="avoid-break mt-7">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wide text-[var(--muted-foreground)] uppercase">By platform, this week</h2>
        <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-b text-left text-[11px] text-[var(--muted-foreground)]">
              <th className="py-1.5 font-medium">Platform</th>
              <th className="py-1.5 text-right font-medium">Spend</th>
              {hasRevenue && <th className="py-1.5 text-right font-medium">Revenue</th>}
              {hasRevenue && <th className="py-1.5 text-right font-medium">ROAS</th>}
              <th className="py-1.5 text-right font-medium">Conversions</th>
              <th className="py-1.5 text-right font-medium">CPA</th>
            </tr>
          </thead>
          <tbody>
            {report.platforms.map((p) => (
              <tr key={p.platform} className="border-b last:border-0">
                <td className="py-2 font-medium">
                  <span className="mr-2 inline-block size-2 rounded-full align-middle" style={{ background: `var(--series-${p.platform})` }} />
                  {PLATFORM_LABEL[p.platform] ?? p.platform}
                </td>
                <PrintCell v={p.spend} prev={p.spend__prev} format="currency" ccy={ccy} good="neutral" />
                {hasRevenue && <PrintCell v={p.revenue} prev={p.revenue__prev} format="currency" ccy={ccy} good="up" />}
                {hasRevenue && <PrintCell v={p.roas} prev={p.roas__prev} format="ratio" ccy={ccy} good="up" />}
                <PrintCell v={p.conversions} prev={p.conversions__prev} format="number" ccy={ccy} good="up" />
                <PrintCell v={p.cpa} prev={p.cpa__prev} format="currency2" ccy={ccy} good="down" />
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>

      {/* Sources */}
      {used.length > 0 && (
        <section className="mt-8 border-t pt-4">
          <h2 className="mb-2 text-[11px] font-semibold tracking-wide text-[var(--muted-foreground)] uppercase">Where each number comes from</h2>
          <ol className="grid gap-x-6 gap-y-1 text-[10.5px] text-[var(--muted-foreground)] sm:grid-cols-2">
            {used.map((id) => {
              const f = report.facts[id];
              return (
                <li key={id} className="flex gap-2">
                  <span className="tabular w-4 shrink-0 text-right">{notes[id]}</span>
                  <span className="min-w-0">
                    <span className="text-[var(--foreground)]">{formatFact(f, ccy)}</span> · {f.label}
                    <span className="opacity-75"> · {f.sql ? "SQL on the warehouse (fct_ad_daily)" : factSource(id).split(":")[0]}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <footer className="mt-8 flex flex-wrap justify-between gap-2 border-t pt-3 text-[10px] text-[var(--muted-foreground)]">
        <span>
          Prepared by <BrandName className="font-medium" /> · generated {formatDate(today, { day: "numeric", month: "short", year: "numeric" })}
        </span>
        <span>Every figure is bound to a warehouse query and independently verified. Synthetic demo data.</span>
      </footer>
    </div>
  );
}

function PrintSection({
  title,
  items,
  report,
  notes,
  accent,
  numbered,
}: {
  title: string;
  items: ReportSection[];
  report: Report;
  notes: Record<string, number>;
  accent: string;
  numbered?: boolean;
}) {
  return (
    <section className="avoid-break">
      <h2 className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wide uppercase" style={{ color: accent }}>
        <span className="inline-block h-3 w-1 rounded-full" style={{ background: accent }} />
        {title}
      </h2>
      {items.length === 0 ? (
        <p className="text-[var(--muted-foreground)]">Nothing to report this week.</p>
      ) : (
        <ol className="space-y-2">
          {items.map((s, i) => (
            <li key={i} className="flex gap-2">
              <span className="tabular w-4 shrink-0 pt-px text-[11px] text-[var(--muted-foreground)]">{numbered ? `${i + 1}.` : "•"}</span>
              <FactMarkdown markdown={s.markdown} facts={report.facts} currency={report.currency} variant="plain" footnotes={notes} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function PrintDelta({ delta: d, good }: { delta: number | null; good: string }) {
  const tone = deltaTone(d, good);
  const Icon = d === null || Math.abs(d) < 0.005 ? Minus : d > 0 ? ArrowUpRight : ArrowDownRight;
  const color = tone === "good" ? "var(--good-text)" : tone === "bad" ? "var(--critical)" : "var(--muted-foreground)";
  return (
    <div className="tabular mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium" style={{ color }}>
      <Icon className="size-3" aria-hidden />
      {formatDelta(d)} <span className="font-normal text-[var(--muted-foreground)]">vs prior week</span>
    </div>
  );
}

function PrintCell({ v, prev, format, ccy, good }: { v: number | null; prev: number | null; format: string; ccy: string; good: string }) {
  const d = delta(v, prev);
  const tone = deltaTone(d, good);
  const color = tone === "good" ? "var(--good-text)" : tone === "bad" ? "var(--critical)" : "var(--muted-foreground)";
  return (
    <td className="py-2 text-right">
      <div className="tabular font-medium">{formatMetric(v, format, ccy)}</div>
      <div className="tabular text-[10px]" style={{ color }}>
        {formatDelta(d)}
      </div>
    </td>
  );
}
