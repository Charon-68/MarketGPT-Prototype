/**
 * API client. Talks to the FastAPI service; if it is unreachable (e.g. the free
 * Render instance is asleep) GET requests fall back to static JSON snapshots
 * bundled in /public/snapshots (ADR-015), so the demo never shows a blank screen.
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let usingSnapshots = false;
let snapshotSince = 0;
/** When the current snapshot stretch began (ms epoch), for the wake-up progress bar. */
export function snapshotStartedAt() {
  return snapshotSince;
}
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
  if (v) snapshotSince = Date.now();
  if (v) setConnecting(false);
  listeners.forEach((l) => l(v));
}

/**
 * Doherty threshold: if the API hasn't answered anything yet and a request is still pending
 * after WAKING_NOTE_MS, say so (the topbar shows "Connecting to the API…") instead of leaving
 * only skeletons. Cleared by the first answer or by the switch to snapshots.
 */
const WAKING_NOTE_MS = 400;
let connecting = false;
const connectingListeners = new Set<(v: boolean) => void>();
export function onApiConnecting(fn: (v: boolean) => void) {
  connectingListeners.add(fn);
  fn(connecting);
  return () => {
    connectingListeners.delete(fn);
  };
}
function setConnecting(v: boolean) {
  if (connecting === v) return;
  connecting = v;
  connectingListeners.forEach((l) => l(v));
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

/**
 * A sleeping free-tier API doesn't refuse connections: it holds them for ~50s while it
 * boots. So GETs time out after GET_TIMEOUT_MS and fall back to the snapshot, while one
 * background /health ping wakes the API. When it answers, snapshot mode turns off and
 * the providers refetch everything live.
 */
const GET_TIMEOUT_MS = 6000;
let apiAwake = false;
let waking: Promise<void> | null = null;

export function wakeApi(): Promise<void> {
  if (apiAwake) return Promise.resolve();
  waking ??= fetch(`${API_URL}/health`, { cache: "no-store" })
    .then((r) => {
      if (r.ok) {
        apiAwake = true;
        setConnecting(false);
        setSnapshotMode(false);
      }
    })
    .catch(() => {})
    .finally(() => {
      waking = null;
    });
  return waking;
}

export async function apiGet<T>(path: string, init?: RequestInit): Promise<T> {
  // While the API is known to be asleep, serve snapshots straight away (if this view has one).
  if (usingSnapshots && !apiAwake) {
    void wakeApi();
    try {
      return await fetchSnapshot<T>(path);
    } catch {
      /* no snapshot for this view: wait for the live API below */
    }
  }
  const slowOk = path.includes("refresh="); // deliberate regeneration can take a while
  const note = apiAwake ? undefined : setTimeout(() => !apiAwake && setConnecting(true), WAKING_NOTE_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      cache: "no-store",
      signal: init?.signal ?? (slowOk ? undefined : AbortSignal.timeout(GET_TIMEOUT_MS)),
    });
  } catch (e) {
    clearTimeout(note);
    void wakeApi();
    try {
      return await fetchSnapshot<T>(path);
    } catch {
      if (e instanceof DOMException && e.name === "TimeoutError") {
        // No snapshot: give the waking API one patient retry instead of failing.
        await wakeApi();
        return apiGet<T>(path, { ...init, signal: AbortSignal.timeout(60_000) });
      }
      throw e;
    }
  }
  clearTimeout(note);
  apiAwake = true;
  setConnecting(false);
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
