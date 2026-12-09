"use client";

import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { Bot, Building2, Moon, Palette } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect } from "react";

import { NAV_DATA, NAV_MAIN } from "@/components/app/nav";
import { useScopedHref } from "@/components/app/scoped-link";
import { useBrand } from "@/components/brand/brand-provider";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useClients } from "@/hooks/use-api";
import { useScope } from "@/hooks/use-scope";
import { BRAND_PRESETS } from "@/lib/brand";

/** Fallback only: the menu shows the API's per-client suggestions (the same list recorded answers are keyed on). */
export const STARTER_QUESTIONS = [
  "Compare ROAS by platform for the last 30 days",
  "Which campaigns should we pause or scale, and why?",
  "How is spend pacing against the December budget?",
];

export function CommandMenu({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const router = useRouter();
  const scoped = useScopedHref();
  const { setScope } = useScope();
  const { data: clients } = useClients();
  const { setBrand } = useBrand();
  const { client } = useScope();
  const { data: suggested } = useQuery({
    queryKey: ["suggested", client],
    queryFn: () => apiGet<{ questions: { question: string }[] }>(`/api/copilot/suggested?client=${client}`),
    enabled: open,
  });
  const starters = suggested?.questions.map((q) => q.question) ?? STARTER_QUESTIONS;
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(!open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [open, setOpen]);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Command menu" description="Jump anywhere or ask the copilot">
      <CommandInput placeholder="Type a page, client, or a question for the copilot…" />
      <CommandList>
        <CommandEmpty>No match. Press enter in the Copilot to ask anything.</CommandEmpty>
        <CommandGroup heading="Ask the copilot">
          {starters.map((q) => (
            <CommandItem key={q} value={`ask ${q}`} onSelect={() => run(() => router.push(scoped(`/workspace/copilot?q=${encodeURIComponent(q)}`)))}>
              <Bot />
              {q}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Go to">
          {[...NAV_MAIN, ...NAV_DATA].map((n) => (
            <CommandItem key={n.href} value={`go ${n.title} ${n.description}`} onSelect={() => run(() => router.push(scoped(n.href)))}>
              <n.icon />
              {n.title}
              <span className="text-muted-foreground ml-2 truncate text-xs">{n.description}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Switch client">
          {(clients ?? []).map((c) => (
            <CommandItem key={c.client_id} value={`client ${c.name}`} onSelect={() => run(() => setScope({ client: c.client_id, platforms: [] }))}>
              <Building2 />
              {c.name}
              <CommandShortcut>{c.reporting_currency}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Appearance">
          {Object.entries(BRAND_PRESETS).map(([k, b]) => (
            <CommandItem key={k} value={`brand ${b.agencyName}`} onSelect={() => run(() => setBrand(b))}>
              <Palette />
              White-label as {b.agencyName}
              <span className="ml-auto flex gap-1">
                <span className="size-3 rounded-full" style={{ background: b.primary }} />
                <span className="size-3 rounded-full" style={{ background: b.accent }} />
              </span>
            </CommandItem>
          ))}
          <CommandItem value="toggle theme dark light" onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}>
            <Moon />
            Toggle dark / light
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
