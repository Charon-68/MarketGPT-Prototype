"use client";

import { parseAsArrayOf, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";

export const PRESETS = ["last_7d", "last_week", "last_14d", "last_30d", "this_month", "last_month", "last_90d"] as const;
export type Preset = (typeof PRESETS)[number];

export const PRESET_LABEL: Record<Preset, string> = {
  last_7d: "Last 7 days",
  last_week: "Last week (Mon–Sun)",
  last_14d: "Last 14 days",
  last_30d: "Last 30 days",
  this_month: "Month to date",
  last_month: "Last month",
  last_90d: "Last 90 days",
};

/** Workspace scope lives in the URL (nuqs) so every view is shareable/bookmarkable. */
export function useScope() {
  const [scope, setScope] = useQueryStates(
    {
      client: parseAsString.withDefault("lumen"),
      preset: parseAsStringLiteral(PRESETS).withDefault("last_30d"),
      platforms: parseAsArrayOf(parseAsString).withDefault([]),
    },
    { history: "replace" },
  );
  return { ...scope, setScope };
}

export function scopeParams(s: { client: string; preset: string; platforms: string[] }) {
  return { client: s.client, preset: s.preset, platforms: s.platforms.length ? s.platforms : undefined };
}
