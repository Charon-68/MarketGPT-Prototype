"use client";

import { CalendarDays, CloudOff, Loader2, Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { CommandMenu } from "@/components/app/command-menu";
import { PlatformIcon } from "@/components/app/platform-icon";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useClients } from "@/hooks/use-api";
import { PRESET_LABEL, PRESETS, useScope } from "@/hooks/use-scope";
import { onApiConnecting, onSnapshotMode, snapshotStartedAt } from "@/lib/api";
import { useStill } from "@/lib/use-still";
import { formatMoney, PLATFORM_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ClientSwitcher() {
  const { client, setScope } = useScope();
  const { data: clients } = useClients();
  return (
    <Select value={client} onValueChange={(v) => setScope({ client: v, platforms: [] })}>
      <SelectTrigger size="sm" className="w-[132px] min-w-0 font-medium sm:w-[210px]" aria-label="Client">
        <SelectValue placeholder="Client" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Clients</SelectLabel>
          {(clients ?? []).map((c) => (
            <SelectItem key={c.client_id} value={c.client_id}>
              <span className="flex w-full items-center gap-2">
                <span
                  className="flex size-5 items-center justify-center rounded text-[10px] font-semibold text-white"
                  style={{ background: clientColor(c.client_id) }}
                >
                  {c.name[0]}
                </span>
                <span>{c.name}</span>
                <span className="text-muted-foreground ml-auto pl-3 text-xs">{c.reporting_currency}</span>
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function clientColor(id: string) {
  return { lumen: "#c2417a", northwind: "#2563eb", kora: "#111827", chaipoint: "#b45309" }[id] ?? "#6b7280";
}

function DateRangeSelect() {
  const { preset, setScope } = useScope();
  return (
    <Select value={preset} onValueChange={(v) => setScope({ preset: v as (typeof PRESETS)[number] })}>
      <SelectTrigger size="sm" className="w-[128px] min-w-0 sm:w-[190px]" aria-label="Date range">
        <CalendarDays className="text-muted-foreground" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PRESETS.map((p) => (
          <SelectItem key={p} value={p}>
            {PRESET_LABEL[p]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PlatformFilter() {
  const { client, platforms, setScope } = useScope();
  const { data: clients } = useClients();
  // Always in the canonical order (the charts' order too), so the toggles don't reshuffle when
  // the client list arrives.
  const own = clients?.find((c) => c.client_id === client)?.platforms;
  const available = ["meta", "google", "tiktok"].filter((p) => !own || own.includes(p));
  return (
    <ToggleGroup
      type="multiple"
      size="sm"
      variant="outline"
      value={platforms}
      onValueChange={(v) => setScope({ platforms: v.length === available.length ? [] : v })}
      aria-label="Platforms"
    >
      {available.map((p) => (
        <Tooltip key={p}>
          <TooltipTrigger asChild>
            <ToggleGroupItem value={p} aria-label={PLATFORM_LABEL[p]} className="px-2.5">
              <PlatformIcon platform={p} className="size-3.5" />
              <span className="hidden xl:inline">{PLATFORM_LABEL[p]}</span>
            </ToggleGroupItem>
          </TooltipTrigger>
          <TooltipContent>{platforms.length === 0 ? `All platforms: click to focus ${PLATFORM_LABEL[p]}` : `Toggle ${PLATFORM_LABEL[p]}`}</TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden dark:block" />
      <Moon className="dark:hidden" />
    </Button>
  );
}

/**
 * Honest API status, placed so its late arrival never moves anything. From `sm` up it sits in a
 * flex-1 spacer before the right-hand group: the spacer always fills the free space, so the group
 * stays put and the badge only uses (and truncates to) what is left. Inside the group it grew the
 * group leftwards, which counts as a layout shift. Phones have no free space, so there it is a
 * fixed pill at the bottom of the screen instead. Only one of the two is ever displayed.
 */
function SnapshotBadge({ pill = false }: { pill?: boolean }) {
  const [snap, setSnap] = useState(false);
  const [connecting, setConnecting] = useState(false);
  useEffect(() => onSnapshotMode(setSnap), []);
  useEffect(() => onApiConnecting(setConnecting), []);
  const shape = pill
    ? "bg-background/90 pointer-events-auto shadow-sm backdrop-blur-md sm:hidden"
    : "min-w-0 overflow-hidden whitespace-nowrap";
  if (connecting && !snap)
    return (
      <span role="status" className={cn("text-muted-foreground flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs", shape)}>
        <Loader2 className="size-3 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
        <span className="min-w-0 truncate">Connecting to the API…</span>
      </span>
    );
  if (!snap) return null;
  if (pill)
    return (
      <span role="status" className={cn("text-warning flex items-center gap-1 rounded-full border border-current/30 px-2.5 py-1 text-xs", shape)}>
        <CloudOff className="size-3 shrink-0" aria-hidden />
        Waking the free API · showing a snapshot
      </span>
    );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="status" className={cn("text-warning flex items-center gap-1 rounded-full border border-current/30 px-2 py-0.5 text-xs", shape)}>
          <CloudOff className="size-3 shrink-0" aria-hidden />
          {/* Truncates to the free space beside the controls; the tooltip carries the full label. */}
          <span className="min-w-0 truncate">Waking the API · snapshot</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {WAKE_LABEL}. Free hosting sleeps when idle; until it answers you are seeing a bundled snapshot of the same data.
      </TooltipContent>
    </Tooltip>
  );
}

const WAKE_LABEL = "Waking the free API, usually under a minute · showing a snapshot meanwhile";
const TYPICAL_COLD_START_MS = 45_000;

/**
 * Goal gradient, honestly: a thin bar that fills by elapsed time against a typical ~45s cold
 * start, held at 90% until /health answers, then completes and fades. No fake step names.
 */
function WakeProgress() {
  const still = useStill();
  const [snap, setSnap] = useState(false);
  const [wasSnap, setWasSnap] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => onSnapshotMode(setSnap), []);
  if (snap !== wasSnap) {
    setWasSnap(snap);
    if (!snap) setFinishing(true);
  }
  useEffect(() => {
    if (!snap) return;
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 500);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [snap]);
  useEffect(() => {
    if (!finishing) return;
    const t = setTimeout(() => setFinishing(false), 900);
    return () => clearTimeout(t);
  }, [finishing]);

  if (!snap && !finishing) return null;
  const since = snapshotStartedAt();
  const fill = finishing ? 1 : Math.min(Math.max(now - since, 0) / TYPICAL_COLD_START_MS, 0.9);
  return (
    <div
      role="progressbar"
      aria-label="Waking the API"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fill * 100)}
      className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5"
    >
      <div
        className="bg-brand h-full origin-left"
        style={{
          transform: `scaleX(${fill})`,
          opacity: finishing ? 0 : 1,
          // Time-proportional fill moves linearly; the fade-out eases out after the bar completes.
          transition: still ? "none" : "transform 500ms linear, opacity var(--dur-fade) var(--ease-out) 400ms",
        }}
      />
    </div>
  );
}

export function Topbar({ title }: { title?: string }) {
  const [open, setOpen] = useState(false);
  const { client } = useScope();
  const { data: clients } = useClients();
  const c = clients?.find((x) => x.client_id === client);
  return (
    <>
      <header className="bg-background/80 dark:bg-[color-mix(in_oklch,var(--space)_62%,transparent)] sticky top-0 z-20 flex h-14 min-w-0 max-w-full shrink-0 items-center gap-1.5 overflow-hidden border-b px-2 backdrop-blur-md sm:gap-2 sm:px-3 md:rounded-t-xl">
        <WakeProgress />
        <SidebarTrigger />
        <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />
        <ClientSwitcher />
        {c && (
          <span className="text-muted-foreground hidden text-xs 2xl:inline">
            {c.goal} · 90d spend {formatMoney(c.spend_90d, c.reporting_currency, { compact: true })}
          </span>
        )}
        {title && <span className="sr-only">{title}</span>}
        <div className="hidden min-w-0 flex-1 justify-end sm:flex">
          <SnapshotBadge />
        </div>
        <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:ml-0 sm:gap-2">
          <div className="hidden xl:block">
            <PlatformFilter />
          </div>
          <DateRangeSelect />
          {/* min-w covers the label in its final font, so the web-font swap can't widen it after paint. */}
          <Button variant="outline" size="sm" className="text-muted-foreground hidden min-w-44 gap-2 lg:flex" onClick={() => setOpen(true)}>
            <Search />
            <span>Search or ask…</span>
            {/* Fixed width: "⌘" is outside the preloaded font subsets and swaps late, which resized the
                button and nudged the whole right-anchored group (a small layout shift). */}
            <kbd className="bg-muted inline-flex w-7 justify-center rounded font-mono text-[10px]">⌘K</kbd>
          </Button>
          <ThemeToggle />
        </div>
        <CommandMenu open={open} setOpen={setOpen} />
      </header>
      {/* Outside the header: its backdrop-filter would make it the containing block of a fixed child. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4 sm:hidden">
        <SnapshotBadge pill />
      </div>
    </>
  );
}
