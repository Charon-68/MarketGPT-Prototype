"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { API_URL } from "@/lib/api";

import type { CopilotEvent, Turn } from "./types";

/**
 * Parse a text/event-stream body. EventSource can't POST, so we read the fetch
 * body ourselves: blocks are separated by a blank line; `data:` lines carry JSON,
 * `event:` names the type when the JSON doesn't, `:` lines are keep-alives.
 */
export async function* readSse(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<CopilotEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    while (true) {
      if (signal?.aborted) return;
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const blocks = buf.split(/\r?\n\r?\n/);
      buf = blocks.pop() ?? "";
      for (const block of blocks) {
        const ev = parseBlock(block);
        if (ev) yield ev;
      }
    }
    const tail = parseBlock(buf);
    if (tail) yield tail;
  } finally {
    reader.releaseLock();
  }
}

function parseBlock(block: string): CopilotEvent | null {
  let name: string | null = null;
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    const i = line.indexOf(":");
    const field = i === -1 ? line : line.slice(0, i);
    const value = i === -1 ? "" : line.slice(i + 1).replace(/^ /, "");
    if (field === "event") name = value;
    else if (field === "data") data.push(value);
  }
  if (!data.length) return null;
  try {
    const parsed = JSON.parse(data.join("\n"));
    if (!parsed.type && name) parsed.type = name;
    return parsed as CopilotEvent;
  } catch {
    return null;
  }
}

const STEP_STATUS: Record<string, string> = {
  query_metrics: "Querying metrics",
  run_sql: "Running SQL",
  get_anomalies: "Checking anomalies",
  get_pacing: "Checking budget pacing",
  get_budget_advice: "Fitting response curves",
};

let seq = 0;
const newId = () => `turn-${Date.now().toString(36)}-${++seq}`;

/** Thread state for one client. Each ask() streams one turn from POST /api/copilot. */
export function useCopilot(clientId: string, opts: { liveAvailable: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const turnsRef = useRef<Turn[]>([]);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const patch = useCallback((id: string, fn: (t: Turn) => Turn) => {
    setTurns((ts) => ts.map((t) => (t.id === id ? fn(t) : t)));
  }, []);

  const busy = turns.some((t) => !t.done);

  const ask = useCallback(
    async (question: string, forceLive = false) => {
      const q = question.trim();
      if (q.length < 2) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const id = newId();
      const startedAt = performance.now();
      // Conversation context only matters for live answers (the server always goes live when history is sent),
      // so without a live model we ask each question standalone and recorded answers still replay.
      const history = opts.liveAvailable
        ? turnsRef.current
            .filter((t) => t.answer)
            .slice(-3)
            .flatMap((t) => [
              { role: "user", content: t.question },
              { role: "assistant", content: t.answer!.answer },
            ])
        : [];
      setTurns((ts) => [
        ...ts,
        { id, question: q, forceLive, status: "Connecting", steps: [], done: false, startedAt },
      ]);

      const finish = (fn: (t: Turn) => Turn) =>
        patch(id, (t) => ({ ...fn(t), done: true, status: null, elapsedMs: performance.now() - startedAt }));

      let res: Response;
      try {
        res = await fetch(`${API_URL}/api/copilot`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify({ question: q, client_id: clientId, history, force_live: forceLive }),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (ctrl.signal.aborted) return finish((t) => ({ ...t, error: { message: "Stopped.", code: "aborted" } }));
        return finish((t) => ({
          ...t,
          error: { message: `Couldn't reach the API (${(e as Error).message}). It may be waking up; try again in a moment.`, code: "network" },
        }));
      }
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        const detail = typeof body.detail === "string" ? body.detail : res.statusText;
        return finish((t) => ({
          ...t,
          error: { message: detail || `Request failed (${res.status})`, code: res.status === 429 ? "rate_limited" : "http" },
        }));
      }

      let sawFinal = false;
      try {
        for await (const ev of readSse(res.body, ctrl.signal)) {
          switch (ev.type) {
            case "status":
              patch(id, (t) => ({ ...t, status: ev.text }));
              break;
            case "tool_call":
              patch(id, (t) => ({
                ...t,
                status: STEP_STATUS[ev.name] ?? `Running ${ev.name}`,
                steps: [...t.steps, { key: `${id}-${t.steps.length}`, name: ev.name, input: ev.input }],
              }));
              break;
            case "tool_result":
              patch(id, (t) => {
                const steps = [...t.steps];
                const i = steps.findIndex((s) => !s.result && s.name === ev.name);
                const { type: _type, ...result } = ev;
                void _type;
                if (i >= 0) steps[i] = { ...steps[i], result };
                else steps.push({ key: `${id}-${steps.length}`, name: ev.name, input: ev.input, result });
                return { ...t, steps };
              });
              break;
            case "final":
              sawFinal = true;
              finish((t) => ({ ...t, answer: ev.payload }));
              break;
            case "error":
              sawFinal = true;
              finish((t) => ({ ...t, error: { message: ev.message, code: ev.code } }));
              break;
          }
        }
      } catch (e) {
        if (!ctrl.signal.aborted) {
          sawFinal = true;
          finish((t) => ({ ...t, error: { message: `The stream broke: ${(e as Error).message}`, code: "stream" } }));
        }
      }
      if (!sawFinal) {
        finish((t) => ({
          ...t,
          error: ctrl.signal.aborted ? { message: "Stopped.", code: "aborted" } : { message: "The stream ended without an answer.", code: "stream" },
        }));
      }
    },
    [clientId, opts.liveAvailable, patch],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const reset = useCallback(() => {
    abortRef.current?.abort();
    setTurns([]);
  }, []);

  return { turns, busy, ask, stop, reset };
}
