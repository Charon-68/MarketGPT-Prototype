export type MappingMethod = "fingerprint" | "fuzzy" | "llm" | "none" | "manual";

export type MappingRow = {
  source_col: string;
  target_col: string | null;
  method: MappingMethod;
  confidence: number;
  sample: string[];
};

export type UploadResponse = {
  upload_id: string;
  filename: string;
  rows: number;
  columns: string[];
  preview: Record<string, string>[];
  platform_guess: string | null;
  confidence: number;
  mapping: MappingRow[];
  unmapped_required: string[];
  targets: string[];
  note: string | null;
};

export type ConfirmResponse = {
  stats: {
    source_file: string;
    platform: string;
    client_id: string;
    rows_in: number;
    loaded: number;
    rejected: number;
    deduped: number;
    rejected_reasons: Record<string, number>;
    handled: string[];
    currency_declared: string | null;
    currency_master: string | null;
  };
  reconciles: boolean;
  flags: Record<string, number>;
  rejected: Record<string, string>[];
  date_range: { start: string | null; end: string | null };
  preview: Record<string, unknown>[];
  kpis: { columns: string[]; row: (number | null)[] | null; sql: string } | null;
  by_campaign: { columns: string[]; rows: (string | number | null)[][] } | null;
};

/** The fields the API refuses to confirm without (api/app/routers/upload.py). */
export const REQUIRED = ["date", "campaign_name", "spend"];

export const TARGET_LABEL: Record<string, string> = {
  date: "Date",
  campaign_id: "Campaign ID",
  campaign_name: "Campaign name",
  spend: "Spend",
  impressions: "Impressions",
  clicks: "Clicks",
  conversions: "Conversions",
  conversion_value: "Conversion value",
  currency: "Currency",
};

export const KPI_META: Record<string, { label: string; format: string }> = {
  spend: { label: "Spend", format: "currency" },
  impressions: { label: "Impressions", format: "int" },
  clicks: { label: "Clicks", format: "int" },
  conversions: { label: "Conversions", format: "number" },
  revenue: { label: "Revenue", format: "currency" },
  ctr: { label: "CTR", format: "pct" },
  cpc: { label: "CPC", format: "currency2" },
  cpa: { label: "CPA", format: "currency2" },
  roas: { label: "ROAS", format: "ratio" },
};

export const SAMPLES = [
  {
    file: "tiktok_ui_export_kora.csv",
    title: "TikTok UI export",
    blurb: "Kora Streetwear · USD · known TikTok headers",
    client: "kora",
  },
  {
    file: "agency_custom_export.csv",
    title: "Agency custom sheet",
    blurb: "Lumen Skincare · INR · renamed columns, text dates",
    client: "lumen",
  },
];
