/**
 * API client. Talks to the FastAPI service; if it is unreachable (e.g. the free
 * Render instance is asleep) GET requests fall back to static JSON snapshots
 * bundled in /public/snapshots (ADR-015), so the demo never shows a blank screen.
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let usingSnapshots = false;
const listeners = new Set<(v: boolean) => void>();
export function onSnapshotMode(fn: (v: boolean) => void) {
  listeners.add(fn);
  fn(usingSnapshots);
  return () => {
    listeners.delete(fn);
  };
}
function setSnapshotMode(v: boolean) {
  if (usingSnapshots === v) return;
  usingSnapshots = v;
  listeners.forEach((l) => l(v));
}

export function snapshotKey(path: string) {
  // "/api/overview?client=lumen&preset=last_30d" -> "overview__client-lumen__preset-last_30d"
  const [p, q = ""] = path.split("?");
  const params = new URLSearchParams(q);
  const parts = [...params.entries()]
    .filter(([, v]) => v !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}-${v.replace(/[^a-zA-Z0-9_.-]/g, "_")}`);
  return [p.replace(/^\/api\//, "").replace(/\//g, "_"), ...parts].join("__");
}

async function fetchSnapshot<T>(path: string): Promise<T> {
  const res = await fetch(`/snapshots/${snapshotKey(path)}.json`);
  if (!res.ok) throw new ApiError("API unreachable and no snapshot for this view", 503);
  setSnapshotMode(true);
  return (await res.json()) as T;
}

export async function apiGet<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, cache: "no-store" });
  } catch {
    return fetchSnapshot<T>(path);
  }
  if (res.status >= 500 || res.status === 0) {
    try {
      return await fetchSnapshot<T>(path);
    } catch {
      /* fall through to the real error */
    }
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.detail ?? res.statusText, res.status);
  }
  setSnapshotMode(false);
  return (await res.json()) as T;
}

export async function apiPost<T>(path: string, body: unknown, init?: RequestInit): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    body: isForm ? body : JSON.stringify(body),
    headers: isForm ? undefined : { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    throw new ApiError(typeof b.detail === "string" ? b.detail : res.statusText, res.status);
  }
  return (await res.json()) as T;
}

export function qs(params: Record<string, string | number | boolean | null | undefined | string[]>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v)) {
      if (v.length) p.set(k, v.join(","));
    } else p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}
