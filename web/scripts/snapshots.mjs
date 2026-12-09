// Captures static JSON snapshots of API responses into public/snapshots (ADR-015).
// If the API is asleep or down, lib/api.ts serves these instead and shows a "snapshot" badge.
// Usage: API must be running (default http://localhost:8000):  pnpm snapshots
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const API = (process.env.SNAPSHOT_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
const OUT = path.join(process.cwd(), "public", "snapshots");

// Must stay identical to snapshotKey() in lib/api.ts.
function snapshotKey(p) {
  const [base, q = ""] = p.split("?");
  const params = new URLSearchParams(q);
  const parts = [...params.entries()]
    .filter(([, v]) => v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}-${v.replace(/[^a-zA-Z0-9_.-]/g, "_")}`);
  return [base.replace(/^\/api\//, "").replace(/\//g, "_"), ...parts].join("__");
}

const qs = (o) => {
  const e = Object.entries(o).filter(([, v]) => v !== undefined && v !== "");
  return e.length ? "?" + new URLSearchParams(e).toString() : "";
};

const CLIENTS = ["lumen", "northwind", "kora", "chaipoint"];
const PRESETS = ["last_7d", "last_week", "last_14d", "last_30d", "this_month", "last_month", "last_90d"];
// Scoped views: path + extra params exactly as the components request them.
const SCOPED = [
  ["/api/overview", {}],
  ["/api/platforms", {}],
  ["/api/campaigns", { limit: 60 }],
  ["/api/timeseries", { metrics: "spend,revenue,conversions,roas,cpa" }],
];
// Per-client views that don't depend on the date preset.
const PER_CLIENT = (c) => [
  `/api/pacing?client=${c}`,
  `/api/dq?client=${c}`,
  `/api/reconciliation?client=${c}`,
  `/api/advisor?client=${c}`,
  `/api/report?client=${c}`,
  `/api/copilot/suggested?client=${c}`,
  `/api/anomalies?client=${c}`,
  `/api/anomalies?client=${c}&include_expected=true`,
];
const GLOBAL = [
  "/api/clients", "/api/meta", "/api/lineage", "/api/anomalies", "/api/anomalies?include_expected=true",
  "/api/evals", "/api/prompts", "/api/ai/telemetry",
];

const paths = new Set(GLOBAL);
for (const c of CLIENTS) {
  PER_CLIENT(c).forEach((p) => paths.add(p));
  for (const preset of PRESETS) for (const [p, extra] of SCOPED) paths.add(p + qs({ client: c, preset, ...extra }));
}
for (const extra of process.argv.slice(2)) paths.add(extra); // ad-hoc additions

await mkdir(OUT, { recursive: true });
let ok = 0;
const failed = [];
for (const p of paths) {
  try {
    const res = await fetch(API + p);
    if (!res.ok) throw new Error(String(res.status));
    await writeFile(path.join(OUT, snapshotKey(p) + ".json"), await res.text());
    ok++;
  } catch (e) {
    failed.push(`${p} (${e.message})`);
  }
}
console.log(`snapshots: ${ok} written to public/snapshots, ${failed.length} failed`);
failed.forEach((f) => console.log("  failed:", f));
