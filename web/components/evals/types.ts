export type AnomalyEval = {
  timestamp: string;
  alerts: number;
  labelled: number;
  precision: number;
  recall: number;
  f1: number;
  per_anomaly: { id: string; type: string; client_id: string; platform: string; window: string; detected: boolean; alerts: string[] }[];
  unmatched_alerts: string[];
  explained_by_data_quality: string[];
  note?: string;
};

export type AdvisorFit = {
  client_id: string;
  platform: string;
  b_true: number;
  b_fit: number;
  b_ols: number;
  abs_err: number;
  in_ci: boolean;
  ci: [number, number];
  confidence: string;
};

export type AdvisorEval = {
  timestamp: string;
  elasticity_mae: number;
  elasticity_mae_unpooled: number;
  ci_coverage: number;
  harmful_recommendations: number;
  fits: AdvisorFit[];
  clients: {
    client_id: string;
    objective: string;
    true_gain_pct: number | null;
    oracle_gain_pct: number | null;
    share_of_oracle: number | null;
    harmful: boolean;
    moves: number;
    held_back: boolean;
    win_probability: number | null;
  }[];
};

export type CopilotCase = {
  id: string;
  category: string;
  client_id: string;
  question: string;
  pass: boolean;
  reason?: string | null;
  verification?: string | null;
  tool_calls?: number;
  latency_s?: number;
  cost_usd?: number | null;
};

/** Shape written by api/evals/run.py to results/latest.json. */
export type CopilotEval = {
  timestamp: string;
  prompt_version: string;
  model?: string | null;
  n: number;
  passed: number;
  score: number;
  by_category: Record<string, { n: number; passed: number; score: number }>;
  verified_rate: number;
  latency_p50_s: number | null;
  latency_p95_s: number | null;
  cost_usd: number;
  cases: CopilotCase[];
};

export type EvalsResponse = {
  copilot: CopilotEval | null;
  history: { file: string; prompt_version: string | null; timestamp: string | null; score: number | null; cases: number | null }[];
  anomaly: AnomalyEval | null;
  advisor: AdvisorEval | null;
};

export type PromptsResponse = {
  prompts: { task: string; version: string; active: boolean; text: string }[];
  active: Record<string, string>;
  changelog: string;
};

export type Telemetry = {
  calls: number;
  errors: number;
  refusals: number;
  cost_usd: number;
  tokens_today: number;
  daily_token_cap: number;
  cache_hit_ratio: number | null;
  latency_p50_ms: number | null;
  latency_p95_ms: number | null;
  by_task: Record<string, Record<string, number | null>>;
  recent: Record<string, unknown>[];
  model: string;
  live_available: boolean;
  demo_mode: boolean;
  prompt_versions: Record<string, string>;
};

export const CLIENT_NAME: Record<string, string> = {
  lumen: "Lumen",
  kora: "Kora",
  chaipoint: "Chai Point",
  northwind: "Northwind",
};

export function pct(v: number | null | undefined, d = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  return `${(v * 100).toFixed(d).replace(/\.0$/, "")}%`;
}
