import type { StatusTone } from "@/components/dq/status";

export type DqCheck = {
  run_id: string;
  check_name: string;
  severity: "error" | "warn" | "info";
  table_name: string;
  client_id: string | null;
  platform: string | null;
  failed_rows: number;
  details: unknown;
  checked_at: string;
};

export type DqResponse = {
  summary: { checks: number; passing: number; errors: number; warnings: number; info: number };
  checks: DqCheck[];
  run_id: string | null;
  checked_at: string | null;
};

export type ReconWeek = {
  week: string;
  orders: number | null;
  revenue: number | null;
  claimed_total: number;
  claimed_revenue_total: number;
} & Record<string, number | string | null>;

export type Reconciliation = {
  client_id: string;
  has_orders: boolean;
  series: ReconWeek[];
  ratio: number | null;
  claimed: number;
  orders: number;
  note: string;
  dq_details: {
    overall_ratio: number;
    expected_band: [number, number];
    by_platform_ratio: Record<string, number>;
    flagged_days: string[];
    explanation: string;
    daily: { date: string; claimed: number; actual: number; ratio: number }[];
    weekly: { week_start: string; claimed: number; actual: number; ratio: number }[];
  } | null;
};

export type LineageFile = {
  source_file: string;
  platform: string;
  client_id: string;
  rows_in: number;
  loaded: number;
  rejected: number;
  deduped: number;
  currency_declared: string | null;
  currency_master: string | null;
  rejected_reasons_json: string;
  handled_json: string;
  ingested_at: string;
};

export type Lineage = {
  files: LineageFile[];
  by_platform: { platform: string; rows: number; files: number; flagged_rows: number }[];
};

/** Plain-English descriptions of the checks (docs/DATA_SPEC.md §7). */
export const CHECK_META: Record<string, { label: string; description: string }> = {
  not_null: { label: "Required fields present", description: "Spend, impressions, date and campaign id are never null; bad rows are rejected at ingest, never imputed." },
  unique_natural_key: { label: "Unique natural key", description: "One row per date × client × platform × campaign after de-duplicating restated pulls." },
  non_negative_spend: { label: "Non-negative spend", description: "Negative spend (refunds, credits) is kept in totals but flagged." },
  range_ctr_clicks: { label: "Valid ranges", description: "Clicks ≤ impressions (so CTR ≤ 100%) and no negative counts." },
  outlier_robust_z: { label: "Statistical outliers", description: "Robust z-score (median / MAD) per metric; feeds the anomaly engine, not a defect by itself." },
  currency_consistency: { label: "Currency consistency", description: "The currency declared in each file matches the ad account's master currency." },
  date_continuity: { label: "Date continuity", description: "No missing days per client × platform; a gap means a missed pull, not zero spend." },
  timezone_shift: { label: "Time-zone shift", description: "Exports stamped in UTC instead of the account's time zone are detected and shifted." },
  row_count_reconciliation: { label: "Row-count reconciliation", description: "Per file: raw rows in = loaded + rejected + de-duplicated. Nothing silently disappears." },
  freshness: { label: "Freshness", description: "The latest day per source is no more than one day behind the data end date." },
  campaign_name_hygiene: { label: "Campaign-name hygiene", description: "Untrimmed, renamed, non-ASCII or instruction-like campaign names." },
  parse_normalizations: { label: "Parse normalisations", description: "Format quirks fixed while parsing: micros, decimal commas, delimiters, date formats." },
};

export function checkMeta(name: string) {
  return CHECK_META[name] ?? { label: humanize(name), description: "" };
}

export function humanize(key: string) {
  const s = key.replace(/_/g, " ").replace(/\bjson\b/i, "").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function checkTone(c: { failed_rows: number; severity: string }): StatusTone {
  if (!c.failed_rows) return "pass";
  return c.severity === "error" ? "error" : c.severity === "warn" ? "warn" : "info";
}

const SEV_WEIGHT: Record<string, number> = { error: 3, warn: 1, info: 0 };

/**
 * Severity-weighted share of passing checks: errors count 3×, warnings 1×. Info checks
 * (outliers, hygiene notes) are observations, not defects, so they never lower the score.
 */
export function healthScore(checks: DqCheck[]) {
  let total = 0;
  let passing = 0;
  for (const c of checks) {
    const w = SEV_WEIGHT[c.severity] ?? 1;
    if (!w) continue;
    total += w;
    if (!c.failed_rows) passing += w;
  }
  return total ? Math.round((passing / total) * 100) : null;
}

export function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}
