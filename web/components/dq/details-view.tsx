import { Fragment } from "react";

import { humanize } from "@/components/dq/types";
import { cn } from "@/lib/utils";

/**
 * Renders a check's details_json as readable UI instead of raw JSON:
 * prose fields as sentences, primitive lists as chips, object lists as mini
 * tables, nested objects as key/value grids.
 */
const PROSE_KEYS = ["resolution", "note", "signal", "explanation", "rule", "method"];
const MAX_CHIPS = 14;
const MAX_ROWS = 8;

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export function DetailsView({ details }: { details: unknown }) {
  if (details === null || details === undefined) return <p className="text-muted-foreground text-xs">No details recorded.</p>;
  if (typeof details !== "object" || Array.isArray(details)) return <Value v={details as Json} />;
  const obj = details as Record<string, Json>;
  const prose = PROSE_KEYS.filter((k) => typeof obj[k] === "string" && obj[k]);
  const rest = Object.keys(obj).filter((k) => !prose.includes(k));
  return (
    <div className="space-y-3">
      {prose.length > 0 && (
        <div className="space-y-1.5">
          {prose.map((k) => (
            <p key={k} className="text-sm leading-relaxed">
              <span className="text-muted-foreground mr-1.5 text-xs font-medium tracking-wide uppercase">{humanize(k)}</span>
              <RichText text={obj[k] as string} />
            </p>
          ))}
        </div>
      )}
      {rest.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-[minmax(120px,auto)_1fr]">
          {rest.map((k) => (
            <Fragment key={k}>
              <dt className="text-muted-foreground pt-0.5 text-xs font-medium">{humanize(k)}</dt>
              <dd className="min-w-0 text-sm">
                <Value v={obj[k]} />
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}

function Value({ v }: { v: Json }) {
  if (v === null || v === undefined) return <span className="text-muted-foreground">–</span>;
  if (typeof v === "boolean")
    return <span className={cn("font-medium", v ? "text-[var(--good-text)]" : "text-[var(--critical)]")}>{v ? "Yes" : "No"}</span>;
  if (typeof v === "number") return <span className="tabular font-medium">{fmtNum(v)}</span>;
  if (typeof v === "string") return <Str s={v} />;
  if (Array.isArray(v)) {
    if (!v.length) return <span className="text-muted-foreground text-xs">None</span>;
    if (v.every((x) => x !== null && typeof x === "object" && !Array.isArray(x))) return <MiniTable rows={v as Record<string, Json>[]} />;
    const shown = v.slice(0, MAX_CHIPS);
    return (
      <div className="flex flex-wrap gap-1">
        {shown.map((x, i) => (
          <span key={i} className="bg-muted/70 max-w-full truncate rounded-md border px-1.5 py-0.5 font-mono text-[11px]">
            {typeof x === "object" ? JSON.stringify(x) : String(x)}
          </span>
        ))}
        {v.length > MAX_CHIPS && <span className="text-muted-foreground px-1 text-[11px]">+{v.length - MAX_CHIPS} more</span>}
      </div>
    );
  }
  const entries = Object.entries(v);
  if (!entries.length) return <span className="text-muted-foreground text-xs">None</span>;
  return (
    <div className="bg-muted/30 divide-y rounded-md border">
      {entries.map(([k, x]) => (
        <div key={k} className="flex items-start justify-between gap-4 px-2.5 py-1.5 text-xs">
          <span className="text-muted-foreground min-w-0 truncate font-mono">{k}</span>
          <span className="min-w-0 text-right">
            <Value v={x} />
          </span>
        </div>
      ))}
    </div>
  );
}

function MiniTable({ rows }: { rows: Record<string, Json>[] }) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const shown = rows.slice(0, MAX_ROWS);
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted/50">
          <tr>
            {cols.map((c) => (
              <th key={c} className="text-muted-foreground px-2.5 py-1.5 text-left font-medium whitespace-nowrap">
                {humanize(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {shown.map((r, i) => (
            <tr key={i}>
              {cols.map((c) => (
                <td key={c} className="max-w-[260px] px-2.5 py-1.5 align-top">
                  <Cell v={r[c]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > MAX_ROWS && <div className="text-muted-foreground border-t px-2.5 py-1 text-[11px]">+{rows.length - MAX_ROWS} more rows</div>}
    </div>
  );
}

function Cell({ v }: { v: Json }) {
  if (v === null || v === undefined) return <span className="text-muted-foreground">–</span>;
  if (typeof v === "number") return <span className="tabular">{fmtNum(v)}</span>;
  if (typeof v === "boolean") return <Value v={v} />;
  if (typeof v === "string") return <span className={cn("block truncate", looksLikeId(v) && "font-mono text-[11px]")} title={v}>{fileTail(v)}</span>;
  if (Array.isArray(v)) return <span className="font-mono text-[11px]">{v.length ? v.map(String).join(", ") : "–"}</span>;
  const e = Object.entries(v);
  return <span className="font-mono text-[11px]">{e.length ? e.map(([k, x]) => `${k}: ${String(x)}`).join(", ") : "–"}</span>;
}

function Str({ s }: { s: string }) {
  if (s.length > 60) return <RichText text={s} />;
  return <span className={cn(looksLikeId(s) && "font-mono text-xs")}>{fileTail(s)}</span>;
}

/** Inline `code` spans in prose (the pipeline writes flag names in backticks). */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("`") && p.endsWith("`") ? (
          <code key={i} className="bg-muted rounded px-1 py-0.5 font-mono text-[11px]">
            {p.slice(1, -1)}
          </code>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function looksLikeId(s: string) {
  return /^[\d-]{6,}$/.test(s) || s.includes("/") || /^\d{4}-\d{2}-\d{2}/.test(s) || /^[a-z]+_[a-z_]+$/.test(s);
}

function fileTail(s: string) {
  return s.startsWith("raw/") ? s.slice(4) : s;
}

function fmtNum(v: number) {
  if (Number.isInteger(v)) return v.toLocaleString("en-US");
  return v.toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) < 10 ? 3 : 2 });
}
