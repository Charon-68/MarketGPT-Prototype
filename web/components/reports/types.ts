export type Fact = {
  id: string;
  label: string;
  value: number | null;
  format: string;
  metric?: string;
  currency?: string;
  sql?: string;
};

export type SectionVerification = {
  status: "verified" | "flagged" | "no_numbers" | string;
  checked: number;
  matched?: number;
  unmatched: unknown[];
  unknown_fact_ids?: string[];
};

export type ReportSection = {
  template: string;
  text: string;
  markdown: string;
  fact_ids: string[];
  verification: SectionVerification;
};

export type PlatformRow = Record<string, number | null> & { platform: string };

export type Report = {
  client: { client_id: string; name: string; reporting_currency: string; goal: string; type?: string };
  currency: string;
  range: { start: string; end: string };
  compare_range: { start: string; end: string } | null;
  mode: "ai" | "template";
  prompt_version: string;
  headline: ReportSection;
  highlights: ReportSection[];
  concerns: ReportSection[];
  next_steps: ReportSection[];
  facts: Record<string, Fact>;
  kpis: Record<string, number | null>;
  platforms: PlatformRow[];
  sql: Record<string, string>;
  usage: { cost_usd?: number; latency_ms?: number; output_tokens?: number } | null;
  verification: { status: "verified" | "flagged"; checked: number; unmatched: unknown[] };
  cached?: boolean;
};

export type KpiDef = { key: string; label: string; format: string; good: "up" | "down" | "neutral" };

export const REPORT_KPIS: KpiDef[] = [
  { key: "spend", label: "Spend", format: "currency", good: "neutral" },
  { key: "revenue", label: "Revenue", format: "currency", good: "up" },
  { key: "roas", label: "ROAS", format: "ratio", good: "up" },
  { key: "conversions", label: "Conversions", format: "number", good: "up" },
  { key: "cpa", label: "CPA", format: "currency2", good: "down" },
  { key: "cvr", label: "CVR", format: "pct", good: "up" },
  { key: "ctr", label: "CTR", format: "pct", good: "up" },
];

export function kpisFor(r: Pick<Report, "kpis">) {
  const hasRevenue = (r.kpis.revenue ?? 0) > 0;
  const keys = hasRevenue ? ["spend", "revenue", "roas", "conversions", "cpa", "cvr"] : ["spend", "conversions", "cpa", "cvr", "ctr"];
  return { hasRevenue, defs: keys.map((k) => REPORT_KPIS.find((d) => d.key === k)!).filter((d) => r.kpis[d.key] != null) };
}

export function delta(cur: number | null | undefined, prev: number | null | undefined) {
  if (cur == null || prev == null || prev === 0) return null;
  return (cur - prev) / Math.abs(prev);
}
