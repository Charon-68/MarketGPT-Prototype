/** Shapes of the copilot API (api/app/routers/ai.py, api/app/ai/copilot.py `_finalize`). */

export type DateRange = { start: string; end: string };

export type ToolCall = {
  id: string;
  name: string;
  input: Record<string, unknown>;
  sql?: string | null;
  columns?: string[] | null;
  rows?: (string | number | boolean | null)[][];
  resolved_date_range?: DateRange | null;
  compare_range?: DateRange | null;
  error?: string;
};

export type Fact = {
  id: string;
  label: string;
  value: number | string | null;
  format: string;
  currency?: string;
  metric?: string;
  sql?: string | null;
};

export type ChartSpec = {
  type: "line" | "bar" | "none";
  source_call: string | null;
  x: string | null;
  y: string[];
  series: string | null;
};

export type Verification = {
  status: "verified" | "flagged" | "no_numbers";
  checked: number;
  matched: number;
  unmatched: string[];
  unknown_fact_ids: string[];
  exempt_rules: string[];
};

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cost_usd: number;
  latency_ms: number;
};

export type CopilotAnswer = {
  question: string;
  client_id: string;
  answer: string;
  answer_markdown: string;
  answer_template: string;
  facts: Record<string, Fact>;
  calls: ToolCall[];
  chart: ChartSpec | null;
  followups: string[];
  verification: Verification;
  currency: string;
  prompt_version: string;
  model: string;
  replayed: boolean;
  usage?: Usage;
};

export type CopilotEvent =
  | { type: "status"; text: string }
  | { type: "tool_call"; name: string; input: Record<string, unknown> }
  | ({ type: "tool_result" } & ToolCall)
  | { type: "final"; payload: CopilotAnswer }
  | { type: "error"; message: string; code?: string };

export type Suggested = {
  questions: { question: string; recorded: boolean }[];
  live_available: boolean;
  demo_mode: boolean;
};

/** A tool step as the UI tracks it: pending until its result arrives. */
export type Step = { key: string; name: string; input: Record<string, unknown>; result?: ToolCall };

export type Turn = {
  id: string;
  question: string;
  forceLive: boolean;
  status: string | null;
  steps: Step[];
  answer?: CopilotAnswer;
  error?: { message: string; code?: string };
  done: boolean;
  startedAt: number;
  elapsedMs?: number;
};
