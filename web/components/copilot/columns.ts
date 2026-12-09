import { formatDate, formatMetric, PLATFORM_LABEL } from "@/lib/format";

/** Same column -> format heuristic the API uses for run_sql facts (api/app/ai/tools.py `_sql_facts`). */
export function formatForColumn(col: string): string {
  const c = col.toLowerCase().replace(/__prev$/, "");
  if (c.endsWith("delta_pct")) return "pct_delta";
  if (c.includes("roas")) return "ratio";
  if (["ctr", "cvr"].includes(c) || c.endsWith("_rate") || c.endsWith("_pct") || c.includes("_pct_")) return "pct";
  if (["cpa", "cpc", "cpm"].includes(c)) return "currency2";
  if (["spend", "revenue", "value", "cost", "budget", "plan", "projected"].some((k) => c.includes(k))) return "currency";
  if (["impressions", "clicks", "orders"].includes(c)) return "int";
  return "number";
}

const LABELS: Record<string, string> = {
  roas: "ROAS",
  cpa: "CPA",
  cpc: "CPC",
  cpm: "CPM",
  ctr: "CTR",
  cvr: "CVR",
  aov: "AOV",
  mtd_spend: "MTD spend",
  pacing_pct: "Pacing",
  prorated_plan: "Prorated plan",
  projected_month_end: "Projected month end",
  projected_pct_of_plan: "Projected % of plan",
  conversion_value: "Revenue",
};

export function columnLabel(col: string) {
  const prev = col.endsWith("__prev");
  const base = col.replace(/__prev$/, "");
  const label = LABELS[base.toLowerCase()] ?? base.replace(/_/g, " ").replace(/^\w/, (m) => m.toUpperCase());
  return prev ? `${label} (prev.)` : label;
}

export function formatCell(v: unknown, col: string, ccy: string): string {
  if (v === null || v === undefined) return "–";
  if (typeof v === "number") return formatMetric(v, formatForColumn(col), ccy);
  const s = String(v);
  if (col === "platform") return PLATFORM_LABEL[s] ?? s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDate(s, { day: "numeric", month: "short", year: "2-digit" });
  return s;
}

export function prettyToolName(name: string) {
  return (
    {
      query_metrics: "Query metrics",
      run_sql: "Run SQL",
      get_anomalies: "Get anomalies",
      get_pacing: "Get pacing",
      get_budget_advice: "Budget advisor",
    }[name] ?? name
  );
}
