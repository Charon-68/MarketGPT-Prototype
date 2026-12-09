import { Fragment } from "react";

import type { Alert } from "./types";

/**
 * /api/anomalies returns the deterministic summary with {{fact:id}} placeholders, not
 * rendered text, so we render it here from the alert's own numbers. format_value is a
 * port of api/app/ai/render.py so the UI prints exactly what the report and copilot do.
 */
const SYMBOL: Record<string, string> = { INR: "₹", USD: "$", GBP: "£", AED: "AED " };

function groupDigits(n: number, ccy: string) {
  const s = String(Math.abs(n));
  let out: string;
  if (ccy !== "INR" || s.length <= 3) out = Math.abs(n).toLocaleString("en-US");
  else {
    let head = s.slice(0, -3);
    const tail = s.slice(-3);
    const parts: string[] = [];
    while (head.length > 2) {
      parts.unshift(head.slice(-2));
      head = head.slice(0, -2);
    }
    if (head) parts.unshift(head);
    out = `${parts.join(",")},${tail}`;
  }
  return (n < 0 ? "-" : "") + out;
}

export function formatValue(value: number | string | null | undefined, fmt: string, ccy = "USD"): string {
  if (value === null || value === undefined) return "n/a";
  if (typeof value === "string") return value;
  const v = value;
  const sym = SYMBOL[ccy] ?? `${ccy} `;
  const neg = v < 0 ? "-" : "";
  switch (fmt) {
    case "currency":
      return Math.abs(v) >= 100 ? `${neg}${sym}${groupDigits(Math.round(Math.abs(v)), ccy)}` : `${neg}${sym}${Math.abs(v).toFixed(2)}`;
    case "currency2": {
      const [whole, frac] = Math.abs(v).toFixed(2).split(".");
      return `${neg}${sym}${groupDigits(Number(whole), ccy)}.${frac}`;
    }
    case "int":
      return groupDigits(Math.round(v), ccy);
    case "number":
      return Math.abs(v) >= 100 ? groupDigits(Math.round(v), ccy) : v.toFixed(1);
    case "pct":
      return `${(v * 100).toFixed(2)}%`;
    case "pct_delta":
      return `${v >= 0 ? "+" : "−"}${(Math.abs(v) * 100).toFixed(1)}%`;
    case "ratio":
      return `${v.toFixed(2)}x`;
    case "z":
      return v.toFixed(1);
    default:
      return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
}

export const METRIC_FORMAT: Record<string, string> = {
  spend: "currency",
  ctr: "pct",
  cpa: "currency2",
  conversions: "number",
  cpm: "currency2",
  roas: "ratio",
  cpc: "currency2",
  cvr: "pct",
  clicks: "int",
  impressions: "int",
  revenue: "currency",
};

export const DRIVER_LABEL: Record<string, string> = {
  cpc: "CPC",
  cvr: "Conversion rate",
  clicks: "Clicks",
  impressions: "Impressions",
  cpm: "CPM",
  spend: "Spend",
};

/** The same fact ids anomalies.alert_facts() produces. */
export function alertFacts(a: Alert): Record<string, { value: number | null; format: string }> {
  const f: Record<string, { value: number | null; format: string }> = {
    [`${a.id}.value`]: { value: a.value, format: a.format },
    [`${a.id}.baseline`]: { value: a.baseline, format: a.format },
    [`${a.id}.delta_pct`]: { value: a.delta_pct, format: "pct_delta" },
    [`${a.id}.z`]: { value: a.z_max, format: "z" },
    [`${a.id}.money_at_stake`]: { value: a.money_at_stake, format: "currency" },
  };
  for (const d of a.drivers) {
    const fmt = METRIC_FORMAT[d.metric] ?? "number";
    f[`${a.id}.${d.metric}.value`] = { value: d.value, format: fmt };
    f[`${a.id}.${d.metric}.baseline`] = { value: d.baseline, format: fmt };
    f[`${a.id}.${d.metric}.delta_pct`] = { value: d.delta_pct, format: "pct_delta" };
  }
  return f;
}

const PLACEHOLDER = /\{\{\s*fact:([A-Za-z0-9_.=:-]+)\s*\}\}/g;

/** Render a {{fact:}} template; each substituted number is emphasised and tabular. */
export function RenderedFacts({ template, alert }: { template: string; alert: Alert }) {
  const facts = alertFacts(alert);
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of template.matchAll(PLACEHOLDER)) {
    const i = m.index ?? 0;
    parts.push(<Fragment key={`t${i}`}>{template.slice(last, i)}</Fragment>);
    const f = facts[m[1]];
    parts.push(
      <span key={`f${i}`} className="tabular text-foreground font-medium">
        {f ? formatValue(f.value, f.format, alert.currency) : "⟨unverified⟩"}
      </span>,
    );
    last = i + m[0].length;
  }
  parts.push(<Fragment key="end">{template.slice(last)}</Fragment>);
  return <>{parts}</>;
}
