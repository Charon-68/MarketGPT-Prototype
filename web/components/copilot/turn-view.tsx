"use client";

import { AlertCircle, CornerDownRight, KeyRound, PlayCircle, Radio, RotateCcw, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { DUR, EASE } from "@/lib/motion";
import { useStill } from "@/lib/use-still";
import { cn } from "@/lib/utils";

import { AddToReport } from "./add-to-report";
import { AnswerChart } from "./answer-chart";
import { AnswerMarkdown } from "./answer-markdown";
import { ToolCallCard } from "./tool-call-card";
import type { CopilotAnswer, Turn } from "./types";
import { VerificationBadge } from "./verification-badge";

export function TurnView({
  turn,
  currency,
  recorded,
  onAsk,
  isLast,
}: {
  turn: Turn;
  currency: string;
  recorded: string[];
  onAsk: (q: string, forceLive?: boolean) => void;
  isLast: boolean;
}) {
  const a = turn.answer;
  return (
    <section className="space-y-4" aria-label={`Question: ${turn.question}`}>
      <div className="flex justify-end">
        <div className="bg-secondary text-secondary-foreground max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-[15px] leading-relaxed">
          {turn.question}
          {turn.forceLive && (
            <span className="text-muted-foreground ml-2 inline-flex items-center gap-1 align-middle text-[11px]">
              <Radio className="size-3" aria-hidden /> live
            </span>
          )}
        </div>
      </div>

      <div className="flex gap-3">
        <div
          className={cn(
            "bg-brand/12 text-brand mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_oklch,var(--brand)_30%,transparent)]",
            !turn.done && "animate-pulse",
          )}
          aria-hidden
        >
          <Sparkles className="size-3.5" />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          {turn.status && (
            // aria-live sits on the container, so each new status is announced once.
            <div className="relative flex items-center gap-2 text-sm" role="status" aria-live="polite">
              <StatusSwap text={`${turn.status}…`} />
            </div>
          )}

          {turn.steps.length > 0 && (
            <div className="space-y-1.5">
              {turn.steps.map((s, i) => (
                <motion.div key={s.key} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  <ToolCallCard step={s} currency={a?.currency ?? currency} index={i} />
                </motion.div>
              ))}
            </div>
          )}

          {a && <Answer a={a} turnId={turn.id} question={turn.question} elapsedMs={turn.elapsedMs} onAsk={onAsk} isLast={isLast} />}

          {turn.error && <TurnError turn={turn} recorded={recorded} onAsk={onAsk} />}
        </div>
      </div>
    </section>
  );
}

function Answer({
  a,
  turnId,
  question,
  elapsedMs,
  onAsk,
  isLast,
}: {
  a: CopilotAnswer;
  turnId: string;
  question: string;
  elapsedMs?: number;
  onAsk: (q: string, live?: boolean) => void;
  isLast: boolean;
}) {
  const u = a.usage;
  const tokens = u ? u.input_tokens + u.output_tokens : 0;
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="space-y-4">
      {/* Newest verified answer only: its chips decode into their SQL values beside the Verified sweep. */}
      <AnswerMarkdown
        markdown={a.answer_markdown || a.answer}
        facts={a.facts}
        decodeKey={isLast && a.verification.status === "verified" ? turnId : undefined}
      />

      {a.chart && a.chart.type !== "none" && <AnswerChart spec={a.chart} calls={a.calls} currency={a.currency} />}

      <div className="flex flex-wrap items-center gap-2">
        <VerificationBadge v={a.verification} celebrate={isLast} />
        <AddToReport a={a} id={turnId} question={question} />
        {a.replayed ? (
          <span className="border-border text-muted-foreground inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-xs" title="A recorded answer replayed with the same tool calls; numbers are from the warehouse at record time">
            <PlayCircle className="size-3.5" aria-hidden /> Replayed · recorded
          </span>
        ) : (
          <span className="border-border text-muted-foreground inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-xs">
            <Radio className="text-brand size-3.5" aria-hidden /> Live
          </span>
        )}
      </div>

      <p className="text-muted-foreground tabular text-[11px] leading-relaxed">
        {a.model} · prompt {a.prompt_version}
        {u && tokens > 0 && (
          <>
            {" "}
            · {u.input_tokens.toLocaleString()} in / {u.output_tokens.toLocaleString()} out tokens
            {u.cache_read_tokens > 0 && <> ({u.cache_read_tokens.toLocaleString()} cached)</>}
            {u.cost_usd > 0 && <> · ${u.cost_usd.toFixed(4)}</>}
          </>
        )}
        {u && u.latency_ms > 0 && <> · model time {(u.latency_ms / 1000).toFixed(1)}s</>}
        {elapsedMs !== undefined && <> · {a.replayed ? "replay" : "round trip"} {(elapsedMs / 1000).toFixed(1)}s</>}
        {a.calls.length > 0 && <> · {a.calls.length} tool call{a.calls.length === 1 ? "" : "s"}</>}
      </p>

      {isLast && a.followups.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">Follow up</div>
          <div className="flex flex-wrap gap-1.5">
            {a.followups.map((f) => (
              <Button key={f} variant="outline" size="sm" className="h-auto max-w-full py-1.5 text-left whitespace-normal" onClick={() => onAsk(f)}>
                <CornerDownRight className="text-muted-foreground" aria-hidden />
                {f}
              </Button>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

function TurnError({ turn, recorded, onAsk }: { turn: Turn; recorded: string[]; onAsk: (q: string, live?: boolean) => void }) {
  const e = turn.error!;
  if (e.code === "llm_unavailable" || e.code === "llm_quota") {
    const quota = e.code === "llm_quota";
    return (
      <div className="bg-card/60 rounded-xl border p-4">
        <div className="flex items-start gap-3">
          <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg" aria-hidden>
            <KeyRound className="size-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-medium">{quota ? "Live AI is at its usage limit" : "Live AI needs an API key"}</div>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {quota
                ? "This demo runs on a free-tier LLM key, which allows only a few live questions per minute and per day. Try again later."
                : "This deployment has no LLM API key configured, so new questions can't be answered live."}
              {recorded.length > 0
                ? " Recorded answers are available for the starter questions:"
                : " Recorded answers for the starter questions haven't been captured yet, so there is nothing to replay for this client."}
            </p>
          </div>
        </div>
        {recorded.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5 pl-11">
            {recorded.map((q) => (
              <Button key={q} variant="outline" size="sm" className="h-auto py-1.5 text-left whitespace-normal" onClick={() => onAsk(q)}>
                <PlayCircle className="text-muted-foreground" aria-hidden />
                {q}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (e.code === "aborted") {
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        Stopped.
        <Button variant="ghost" size="xs" onClick={() => onAsk(turn.question, turn.forceLive)}>
          <RotateCcw aria-hidden /> Ask again
        </Button>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-[var(--critical)]/30 bg-[color-mix(in_oklch,var(--critical)_6%,transparent)] p-3.5 text-sm" role="alert">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-[var(--critical)]" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="font-medium">{e.code === "rate_limited" ? "Rate limited" : "The copilot couldn't finish"}</div>
          <p className="text-muted-foreground mt-0.5 break-words">{e.message}</p>
        </div>
        <Button variant="outline" size="xs" onClick={() => onAsk(turn.question, turn.forceLive)}>
          <RotateCcw aria-hidden /> Retry
        </Button>
      </div>
    </div>
  );
}


/** Status text with a soft moving highlight while the copilot works. */
const STATUS_HIDDEN = { opacity: 0, y: 4, filter: "blur(2px)" };
const STATUS_GONE = { opacity: 0, y: -4, filter: "blur(2px)" };

/** "Connecting" → "Checking anomalies…": the new line blurs in as the old one blurs out (≤180ms). */
function StatusSwap({ text }: { text: string }) {
  const still = useStill();
  if (still) return <span className="text-muted-foreground font-medium">{text}</span>;
  // The live region announces only the sr-only copy; lines still fading out stay silent.
  return (
    <>
    <span className="sr-only">{text}</span>
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={text}
        initial={STATUS_HIDDEN}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={STATUS_GONE}
        transition={{ duration: DUR.quick, ease: EASE.out }}
        className="inline-block"
        aria-hidden
      >
        <Shimmer>{text}</Shimmer>
      </motion.span>
    </AnimatePresence>
    </>
  );
}

function Shimmer({ children }: { children: React.ReactNode }) {
  return (
    <motion.span
      className="bg-clip-text font-medium text-transparent"
      style={{
        backgroundImage:
          "linear-gradient(90deg, var(--muted-foreground) 0%, var(--muted-foreground) 40%, var(--foreground) 50%, var(--muted-foreground) 60%, var(--muted-foreground) 100%)",
        backgroundSize: "250% 100%",
      }}
      animate={{ backgroundPosition: ["100% 0%", "-150% 0%"] }}
      transition={{ duration: 1.8, repeat: Infinity, ease: "linear" }}
    >
      {children}
    </motion.span>
  );
}
