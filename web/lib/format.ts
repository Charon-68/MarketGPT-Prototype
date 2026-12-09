/**
 * Number formatting. Money is always shown in the client's reporting currency
 * (ADR-009); INR uses Indian digit grouping (1,20,000) and lakh/crore compaction.
 */
export type MetricFormat = "currency" | "currency2" | "int" | "number" | "pct" | "ratio" | "pct_delta";

const LOCALE: Record<string, string> = { INR: "en-IN", USD: "en-US", GBP: "en-GB", AED: "en-AE" };

export function currencySymbol(ccy: string) {
  return { INR: "₹", USD: "$", GBP: "£", AED: "AED " }[ccy] ?? `${ccy} `;
}

export function formatMoney(v: number | null | undefined, ccy = "USD", opts: { decimals?: number; compact?: boolean } = {}) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const { compact = false } = opts;
  if (compact) return currencySymbol(ccy) + compactNumber(v, ccy);
  const decimals = opts.decimals ?? (Math.abs(v) >= 1000 ? 0 : 2);
  return new Intl.NumberFormat(LOCALE[ccy] ?? "en-US", {
    style: "currency",
    currency: ccy,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(v);
}

export function compactNumber(v: number, ccy?: string) {
  const a = Math.abs(v);
  if (ccy === "INR") {
    if (a >= 1e7) return `${trim(v / 1e7)}Cr`;
    if (a >= 1e5) return `${trim(v / 1e5)}L`;
    if (a >= 1e3) return `${trim(v / 1e3)}k`;
    return trim(v, 0);
  }
  if (a >= 1e9) return `${trim(v / 1e9)}B`;
  if (a >= 1e6) return `${trim(v / 1e6)}M`;
  if (a >= 1e3) return `${trim(v / 1e3)}k`;
  return trim(v, a < 10 ? 2 : 0);
}

function trim(v: number, d = 1) {
  return v.toFixed(Math.abs(v) >= 100 ? 0 : d).replace(/\.0+$/, "");
}

export function formatMetric(v: number | null | undefined, format: MetricFormat | string, ccy = "USD", compact = false) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  switch (format) {
    case "currency":
      return formatMoney(v, ccy, { compact, decimals: compact ? undefined : 0 });
    case "currency2":
      return formatMoney(v, ccy, { decimals: 2 });
    case "int":
      return compact ? compactNumber(v) : Math.round(v).toLocaleString(LOCALE[ccy] ?? "en-US");
    case "number":
      return compact ? compactNumber(v) : v.toLocaleString(LOCALE[ccy] ?? "en-US", { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 });
    case "pct":
      return `${(v * 100).toFixed(2)}%`;
    case "pct_delta":
      return `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
    case "ratio":
      return `${v.toFixed(2)}x`;
    default:
      return String(v);
  }
}

export function formatDelta(delta: number | null | undefined) {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return "–";
  const pct = delta * 100;
  return `${pct >= 0 ? "+" : ""}${Math.abs(pct) >= 100 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

/** Is this change good, bad or neutral given the metric's good direction? */
export function deltaTone(delta: number | null | undefined, goodDirection: string): "good" | "bad" | "neutral" {
  if (delta === null || delta === undefined || !Number.isFinite(delta) || Math.abs(delta) < 0.005) return "neutral";
  if (goodDirection === "neutral") return "neutral";
  const up = delta > 0;
  return (goodDirection === "up") === up ? "good" : "bad";
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-GB", opts);
}

export function formatRange(r?: { start: string; end: string } | null) {
  if (!r) return "";
  return `${formatDate(r.start)} – ${formatDate(r.end, { day: "numeric", month: "short", year: "numeric" })}`;
}

export const PLATFORM_LABEL: Record<string, string> = { meta: "Meta", google: "Google Ads", tiktok: "TikTok" };
export const PLATFORM_COLOR: Record<string, string> = {
  meta: "var(--series-meta)",
  google: "var(--series-google)",
  tiktok: "var(--series-tiktok)",
};
