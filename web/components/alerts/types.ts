/** Shape of GET /api/anomalies (api/app/ai/anomalies.py `_build_alert`). */

export type Severity = "critical" | "high" | "medium" | "info";

export type Driver = {
  metric: string;
  value: number | null;
  baseline: number | null;
  delta_pct: number | null;
  per_day: boolean;
};

export type SeriesPoint = { date: string; value: number | null; baseline: number | null; flagged: boolean };

export type Alert = {
  id: string;
  client_id: string;
  client_name: string;
  currency: string;
  platform: string;
  metric: string;
  metric_label: string;
  format: string;
  start: string;
  end: string;
  days: number;
  direction: "up" | "down";
  tone: "good" | "bad" | "neutral";
  z_max: number;
  value: number | null;
  baseline: number | null;
  delta_pct: number | null;
  money_at_stake: number | null;
  severity: Severity;
  severity_rank: number;
  drivers: Driver[];
  main_driver: string | null;
  series: SeriesPoint[];
  expected: boolean;
  event: string | null;
  kind: "spike" | "shift";
  data_issue: string | null;
  summary: string;
  explanation: { text: string; next_check?: string; template?: string } | null;
};

export type AnomaliesResponse = { alerts: Alert[]; count: number; method: string };
