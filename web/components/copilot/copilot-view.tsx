"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Database, KeyRound, PlayCircle, Plus, ShieldCheck, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { parseAsString, useQueryState } from "nuqs";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCurrentClient } from "@/hooks/use-api";
import { useScope } from "@/hooks/use-scope";
import { apiGet } from "@/lib/api";
import type { Client } from "@/lib/types";
import { cn } from "@/lib/utils";

import { Composer } from "./composer";
import { TurnView } from "./turn-view";
import type { Suggested } from "./types";
import { useCopilot } from "./use-copilot";

export function CopilotView() {
  const { client } = useScope();
  const info = useCurrentClient();
  const suggested = useQuery({
    queryKey: ["copilot-suggested", client],
    queryFn: () => apiGet<Suggested>(`/api/copilot/suggested?client=${encodeURIComponent(client)}`),
    staleTime: 30_000,
  });
  // A thread belongs to one client: switching client starts a fresh thread.
  return <CopilotThread key={client} clientId={client} client={info} suggested={suggested.data} loading={suggested.isLoading} />;
}

function CopilotThread({
  clientId,
  client,
  suggested,
  loading,
}: {
  clientId: string;
  client?: Client;
  suggested?: Suggested;
  loading: boolean;
}) {
  const liveAvailable = suggested?.live_available ?? false;
  const { turns, busy, ask, stop, reset } = useCopilot(clientId, { liveAvailable });
  const [forceLive, setForceLive] = useState(false);
  const [q, setQ] = useQueryState("q", parseAsString.withOptions({ history: "replace" }));
  const askedRef = useRef<string | null>(null);
  const recorded = (suggested?.questions ?? []).filter((x) => x.recorded).map((x) => x.question);
  const currency = client?.reporting_currency ?? "USD";
  const name = client?.name ?? clientId;

  const send = (question: string, live = forceLive) => {
    void ask(question, live && liveAvailable);
  };

  // ?q= deep links (command menu, alerts) ask immediately. Deferred a tick so a
  // StrictMode mount/unmount cycle can't abort the request it just started.
  useEffect(() => {
    if (!q || askedRef.current === q) return;
    const t = setTimeout(() => {
      askedRef.current = q;
      void ask(q, false);
      void setQ(null);
    }, 0);
    return () => clearTimeout(t);
  }, [q, ask, setQ]);

  // A new question scrolls to the top of the viewport and its answer streams in below it,
  // so the reader starts at the top of the answer instead of chasing the bottom.
  const lastId = turns[turns.length - 1]?.id;
  useEffect(() => {
    if (!lastId) return;
    const el = document.getElementById(lastId);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [lastId]);

  const empty = turns.length === 0;

  const liveToggle = (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex items-center gap-2">
          <Switch
            id="run-live"
            size="sm"
            checked={forceLive && liveAvailable}
            onCheckedChange={setForceLive}
            disabled={!liveAvailable}
            aria-describedby="run-live-hint"
          />
          <label htmlFor="run-live" className={cn("select-none", liveAvailable ? "cursor-pointer" : "opacity-60")}>
            Run live
          </label>
        </span>
      </TooltipTrigger>
      <TooltipContent id="run-live-hint" className="max-w-64">
        {liveAvailable
          ? "Skip recorded answers and ask the model live, even for starter questions."
          : "Live AI isn't configured on this deployment (no API key). Recorded answers still replay."}
      </TooltipContent>
    </Tooltip>
  );

  return (
    <div className="relative mx-auto flex min-h-[calc(100svh-3.5rem-2rem)] max-w-3xl flex-col md:min-h-[calc(100svh-3.5rem-3rem)]">
      {!empty && (
        <div className="mb-6 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Copilot · {name}</div>
          </div>
          <Button variant="ghost" size="sm" onClick={reset} aria-label="Start a new chat">
            <Plus /> New chat
          </Button>
        </div>
      )}

      <div className="flex-1">
        {empty ? (
          <EmptyState name={name} suggested={suggested} loading={loading} onAsk={(qq) => send(qq)} />
        ) : (
          <div className="space-y-10 pb-6">
            {turns.map((t, i) => (
              <div
                key={t.id}
                id={t.id}
                className={cn("scroll-mt-20", i === turns.length - 1 && turns.length > 1 && "min-h-[calc(100svh-15rem)]")}
              >
                <TurnView turn={t} currency={currency} recorded={recorded} onAsk={send} isLast={i === turns.length - 1} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="from-background via-background dark:from-[oklch(0.095_0.008_275)] dark:via-[oklch(0.095_0.008_275/85%)] sticky bottom-0 z-10 bg-gradient-to-t from-60% to-transparent pt-6 pb-3 md:pb-4">
        <Composer
          onSubmit={(qq) => send(qq)}
          onStop={stop}
          busy={busy}
          autoFocus={empty}
          placeholder={empty ? `Ask about ${name}…` : "Ask a follow-up…"}
          footer={
            <>
              {liveToggle}
              <span className="hidden items-center gap-1.5 sm:inline-flex">
                <span className="bg-border h-3 w-px" aria-hidden />
                Scoped to {name}
              </span>
            </>
          }
        />
        <p className="text-muted-foreground mt-2 text-center text-[11px]">
          The model never types a number: figures come from SQL and are checked by an independent verifier.
        </p>
      </div>
    </div>
  );
}

function EmptyState({
  name,
  suggested,
  loading,
  onAsk,
}: {
  name: string;
  suggested?: Suggested;
  loading: boolean;
  onAsk: (q: string) => void;
}) {
  const live = suggested?.live_available ?? false;
  const questions = suggested?.questions ?? [];
  const anyRecorded = questions.some((q) => q.recorded);
  return (
    <div className="relative pt-6 md:pt-14">
      <div className="brand-glow pointer-events-none absolute inset-x-0 -top-16 h-96 opacity-80 [mask-image:radial-gradient(60%_55%_at_50%_45%,black,transparent)]" aria-hidden />
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="relative text-center">
        <div className="bg-card/80 mx-auto mb-5 flex size-11 items-center justify-center rounded-xl border shadow-sm">
          <Sparkles className="text-brand size-5" aria-hidden />
        </div>
        <h1 className="text-gradient-brand text-3xl font-semibold tracking-tight md:text-4xl">Ask about {name}</h1>
        <p className="text-muted-foreground mx-auto mt-3 max-w-lg text-[15px] leading-relaxed">
          Plain-English questions over the ad warehouse. The copilot picks the queries, SQL computes every figure, and a verifier
          checks the answer before you see it.
        </p>
        <div className="text-muted-foreground mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <Database className="size-3.5" aria-hidden /> Semantic metrics layer
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" aria-hidden /> Number verifier
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ArrowUpRight className="size-3.5" aria-hidden /> SQL on every fact
          </span>
        </div>
      </motion.div>

      {!loading && suggested && !live && (
        <div className="bg-card/70 relative mx-auto mt-8 flex max-w-xl items-start gap-3 rounded-xl border px-4 py-3 text-sm backdrop-blur" role="note">
          <KeyRound className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="text-muted-foreground leading-relaxed">
            <span className="text-foreground font-medium">Live AI needs an API key.</span>{" "}
            {anyRecorded
              ? "Recorded answers are available for the starter questions marked below."
              : "Recorded answers for the starter questions will replay here once they're captured; new questions need a configured key."}
          </p>
        </div>
      )}

      <div className="relative mt-8 grid gap-2.5 sm:grid-cols-2">
        {loading || !suggested
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[76px] rounded-xl" />)
          : questions.map((q, i) => {
              const usable = live || q.recorded;
              return (
                <motion.button
                  key={q.question}
                  type="button"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 * i + 0.1, duration: 0.25 }}
                  onClick={() => onAsk(q.question)}
                  className={cn(
                    "group bg-card/70 hover:bg-card hover:border-foreground/20 focus-visible:ring-ring/50 flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left text-sm backdrop-blur transition-colors outline-none focus-visible:ring-3",
                    !usable && "opacity-70",
                  )}
                >
                  <span className="leading-snug font-medium">{q.question}</span>
                  <span className="text-muted-foreground inline-flex items-center gap-1 text-[11px]">
                    {q.recorded ? (
                      <>
                        <PlayCircle className="size-3" aria-hidden /> Recorded answer
                      </>
                    ) : live ? (
                      <>
                        <Sparkles className="size-3" aria-hidden /> Live
                      </>
                    ) : (
                      <>
                        <KeyRound className="size-3" aria-hidden /> Needs live AI
                      </>
                    )}
                  </span>
                </motion.button>
              );
            })}
      </div>
    </div>
  );
}
