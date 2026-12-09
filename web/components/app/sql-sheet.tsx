"use client";

import { Check, Copy, Database } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** "Show your working": every screen can reveal the exact SQL behind its numbers. */
/** `reserve` keeps the button's space (invisible) while the SQL is still loading, so the row doesn't shift. */
export function SqlSheet({ sql, label = "SQL", reserve }: { sql?: string[]; label?: string; reserve?: boolean }) {
  if (!sql?.length)
    return reserve ? (
      <Button variant="ghost" size="sm" className="invisible" aria-hidden tabIndex={-1}>
        <Database />
        {label}
      </Button>
    ) : null;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <Database />
          {label}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>The SQL behind these numbers</SheetTitle>
          <SheetDescription>
            Compiled deterministically from the semantic metrics layer (metrics.yml). Ratios are ratios of sums.
          </SheetDescription>
        </SheetHeader>
        <ScrollArea className="h-[calc(100svh-8rem)] px-4">
          <div className="space-y-4 pb-8">
            {sql.map((s, i) => (
              <SqlBlock key={i} sql={s} />
            ))}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}

const KEYWORDS =
  /\b(WITH|AS|SELECT|FROM|WHERE|AND|OR|GROUP BY|ORDER BY|LIMIT|FILTER|BETWEEN|DATE|SUM|NULLIF|CAST|JOIN|LEFT JOIN|USING|ON|IN|DESC|ASC|NULLS LAST|COALESCE|INTERVAL|DAY|CASE|WHEN|THEN|ELSE|END|UNION ALL|date_trunc|list|DISTINCT)\b/g;

export function SqlBlock({ sql, compact = false }: { sql: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const html = sql
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/'[^']*'/g, (m) => `<span class="text-[var(--series-google)]">${m}</span>`)
    .replace(KEYWORDS, (m) => `<span class="text-[var(--brand)] font-medium">${m}</span>`);
  return (
    <div className="bg-muted/50 group relative rounded-lg border">
      <Button
        variant="ghost"
        size="icon-xs"
        className="absolute top-2 right-2 opacity-0 transition-opacity group-hover:opacity-100"
        onClick={() => {
          navigator.clipboard.writeText(sql);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
        aria-label="Copy SQL"
      >
        {copied ? <Check /> : <Copy />}
      </Button>
      <pre
        className={`overflow-x-auto p-3 font-mono leading-relaxed ${compact ? "text-[11px]" : "text-xs"}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
