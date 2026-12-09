"use client";

import { ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useMemo, useState } from "react";

import { SectionTitle } from "@/components/app/page-header";
import { PlatformIcon } from "@/components/app/platform-icon";
import { DetailsView } from "@/components/dq/details-view";
import { StatusBadge, type StatusTone } from "@/components/dq/status";
import { checkMeta, checkTone, type DqCheck } from "@/components/dq/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PLATFORM_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

type Group = { name: string; severity: string; tone: StatusTone; failed: number; rows: DqCheck[]; table: string };

const PORDER = ["meta", "google", "tiktok"];
const TONE_RANK: Record<StatusTone, number> = { error: 0, miss: 0, warn: 1, info: 2, neutral: 3, pass: 4 };

/** One row per check (rolled up across platforms); expand for per-platform details. */
export function ChecksTable({ checks }: { checks: DqCheck[] }) {
  const [filter, setFilter] = useState<"all" | "failing" | "passing">("all");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const groups = useMemo(() => {
    const m = new Map<string, Group>();
    for (const c of checks) {
      const g = m.get(c.check_name) ?? { name: c.check_name, severity: c.severity, tone: "pass" as StatusTone, failed: 0, rows: [], table: c.table_name };
      g.rows.push(c);
      g.failed += c.failed_rows || 0;
      const t = checkTone(c);
      if (TONE_RANK[t] < TONE_RANK[g.tone]) g.tone = t;
      m.set(c.check_name, g);
    }
    for (const g of m.values()) g.rows.sort((a, b) => PORDER.indexOf(String(a.platform)) - PORDER.indexOf(String(b.platform)));
    return [...m.values()].sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || b.failed - a.failed || a.name.localeCompare(b.name));
  }, [checks]);

  const visible = groups.filter((g) => (filter === "all" ? true : filter === "failing" ? g.failed > 0 : g.failed === 0));
  const toggle = (n: string) =>
    setOpen((s) => {
      const x = new Set(s);
      if (x.has(n)) x.delete(n);
      else x.add(n);
      return x;
    });

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-0">
        <div className="px-4">
          <SectionTitle
            hint={`${groups.length} checks across ${checks.length} client × platform runs · click a row for details`}
            right={
              <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
                <TabsList className="h-8">
                  <TabsTrigger value="all" className="px-2.5 text-xs">All</TabsTrigger>
                  <TabsTrigger value="failing" className="px-2.5 text-xs">Flagged</TabsTrigger>
                  <TabsTrigger value="passing" className="px-2.5 text-xs">Passing</TabsTrigger>
                </TabsList>
              </Tabs>
            }
          >
            Checks
          </SectionTitle>
        </div>
        <div className="border-t">
          <div className="text-muted-foreground hidden grid-cols-[110px_minmax(0,1fr)_120px_90px_28px] gap-4 border-b px-4 py-2 text-xs font-medium md:grid">
            <span>Status</span>
            <span>Check</span>
            <span>Platforms</span>
            <span className="text-right">Rows flagged</span>
            <span />
          </div>
          {visible.length === 0 && (
            <div className="text-muted-foreground flex flex-col items-center gap-3 px-4 py-10 text-center text-sm">
              {filter === "failing" ? "Nothing flagged: every check passed." : filter === "passing" ? "No check passed cleanly in this view." : "No checks in this view."}
              {filter !== "all" && (
                <Button variant="outline" size="sm" onClick={() => setFilter("all")}>
                  Show all checks
                </Button>
              )}
            </div>
          )}
          {visible.map((g) => {
            const meta = checkMeta(g.name);
            const isOpen = open.has(g.name);
            const detailRows = g.failed > 0 ? g.rows.filter((r) => r.failed_rows > 0) : g.rows.slice(0, 1);
            return (
              <Fragment key={g.name}>
                <button
                  onClick={() => toggle(g.name)}
                  aria-expanded={isOpen}
                  className={cn(
                    "hover:bg-muted/40 grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 border-b px-4 py-3 text-left md:grid-cols-[110px_minmax(0,1fr)_120px_90px_28px] md:items-center",
                    isOpen && "bg-muted/30",
                  )}
                >
                  <span className="order-2 md:order-none">
                    <StatusBadge tone={g.tone} />
                  </span>
                  <span className="order-1 min-w-0 md:order-none">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-medium">{meta.label}</span>
                      <code className="text-muted-foreground font-mono text-[11px]">{g.name}</code>
                      <span className="text-muted-foreground text-[11px]">· {g.severity === "warn" ? "warning" : g.severity} if failing</span>
                    </span>
                    <span className="text-muted-foreground mt-0.5 block text-xs leading-relaxed">{meta.description}</span>
                  </span>
                  <span className="order-3 flex items-center gap-1.5 md:order-none">
                    {g.rows.map((r) =>
                      r.platform ? (
                        <span
                          key={r.platform}
                          title={`${PLATFORM_LABEL[r.platform] ?? r.platform}: ${r.failed_rows} rows flagged`}
                          className={cn("relative", !r.failed_rows && "opacity-45")}
                        >
                          <PlatformIcon platform={r.platform} />
                          {r.failed_rows > 0 && <span className="bg-foreground ring-card absolute -top-1 -right-1 size-1.5 rounded-full ring-2" />}
                        </span>
                      ) : null,
                    )}
                  </span>
                  <span className={cn("tabular order-4 text-right text-sm md:order-none", g.failed ? "font-semibold" : "text-muted-foreground")}>
                    {g.failed.toLocaleString("en-US")}
                  </span>
                  <ChevronRight className={cn("text-muted-foreground order-5 hidden size-4 transition-transform md:order-none md:block", isOpen && "rotate-90")} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
                      className="overflow-hidden border-b"
                    >
                      <div className="bg-muted/20 space-y-3 px-4 py-4 md:pl-[142px]">
                        {g.failed === 0 && <p className="text-muted-foreground text-xs">Passing on every platform. Showing the configuration from one run:</p>}
                        {detailRows.map((r) => (
                          <div key={`${r.platform}-${r.client_id}`} className="bg-card rounded-lg border p-3">
                            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                              {r.platform && <PlatformIcon platform={r.platform} />}
                              <span className="font-medium">{r.platform ? PLATFORM_LABEL[r.platform] ?? r.platform : "All platforms"}</span>
                              <span className="text-muted-foreground font-mono">{r.table_name}</span>
                              <span className="ml-auto">
                                <StatusBadge tone={checkTone(r)} label={r.failed_rows ? `${r.failed_rows.toLocaleString("en-US")} rows` : "Pass"} />
                              </span>
                            </div>
                            <DetailsView details={r.details} />
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Fragment>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
