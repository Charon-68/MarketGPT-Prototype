export type Client = {
  client_id: string;
  name: string;
  reporting_currency: string;
  timezone: string;
  goal: string;
  aov: number | null;
  type?: string;
  platforms: string[];
  first_date: string;
  last_date: string;
  spend_90d: number;
};

export type Range = { start: string; end: string };

export type Kpi = {
  metric: string;
  label: string;
  format: string;
  good_direction: "up" | "down" | "neutral";
  value: number | null;
  previous: number | null;
  delta_pct: number | null;
  sparkline: { date: string; value: number | null }[];
};

export type ScopeMeta = {
  client: Client;
  currency: string;
  range: Range;
  compare_range: Range | null;
  sql: string[];
};

export type Overview = ScopeMeta & { kpis: Kpi[] };

export type Tabular = ScopeMeta & { columns: string[]; rows: (string | number | null)[][] };

export type Timeseries = Tabular & { total: { columns: string[]; rows: (string | number | null)[][] } };

export type PacingRow = {
  platform: string;
  planned: number;
  mtd_spend: number;
  prorated_plan: number;
  pacing_pct: number | null;
  projected_month_end: number;
  projected_pct_of_plan: number | null;
};

export type Pacing = {
  client: Client;
  currency: string;
  month: string;
  as_of: string;
  days_elapsed: number;
  days_in_month: number;
  platforms: PacingRow[];
  total: Omit<PacingRow, "platform" | "prorated_plan"> & { planned: number };
  sql: string[];
};

export function rowsToObjects<T = Record<string, string | number | null>>(t: { columns: string[]; rows: unknown[][] }): T[] {
  return t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])) as T);
}
