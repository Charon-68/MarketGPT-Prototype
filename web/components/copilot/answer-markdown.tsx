"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { FactChip } from "./fact-chip";
import type { Fact } from "./types";

/** Markdown answer where `[value](#fact:id)` links become fact chips (api/app/ai/render.py). */
/** `decodeKey`: set only for the newest verified answer; its chips decode once (keyed by it). */
export function AnswerMarkdown({ markdown, facts, decodeKey }: { markdown: string; facts: Record<string, Fact>; decodeKey?: string }) {
  const components: Components = {
    a({ href, children }) {
      if (href?.startsWith("#fact:")) {
        const id = decodeURIComponent(href.slice("#fact:".length));
        return <FactChip display={children} fact={facts[id]} factId={id} decodeKey={decodeKey} />;
      }
      return (
        <a href={href} target="_blank" rel="noreferrer" className="text-brand underline underline-offset-2">
          {children}
        </a>
      );
    },
    p: ({ children }) => <p className="my-2.5 first:mt-0 last:mb-0 [:is(h3,h4)+&]:mt-1.5">{children}</p>,
    ul: ({ children }) => <ul className="my-2.5 [:is(h3,h4)+&]:mt-1.5 list-disc space-y-1.5 pl-5 marker:text-[var(--muted-foreground)]">{children}</ul>,
    ol: ({ children }) => <ol className="my-2.5 [:is(h3,h4)+&]:mt-1.5 list-decimal space-y-1.5 pl-5 marker:text-[var(--muted-foreground)]">{children}</ol>,
    strong: ({ children }) => <strong className="text-foreground font-semibold">{children}</strong>,
    // Headings sit closer to what they introduce than to what came before (proximity).
    h1: ({ children }) => <h3 className="mt-6 mb-1.5 text-base font-semibold first:mt-0">{children}</h3>,
    h2: ({ children }) => <h3 className="mt-6 mb-1.5 text-base font-semibold first:mt-0">{children}</h3>,
    h3: ({ children }) => <h4 className="mt-5 mb-1 text-sm font-semibold first:mt-0">{children}</h4>,
    code: ({ children }) => <code className="bg-muted rounded px-1 py-0.5 font-mono text-[0.85em]">{children}</code>,
    table: ({ children }) => (
      <div className="my-3 overflow-x-auto rounded-lg border">
        <table className="w-full text-xs">{children}</table>
      </div>
    ),
    th: ({ children }) => <th className="bg-muted/50 border-b px-2.5 py-1.5 text-left font-medium">{children}</th>,
    td: ({ children }) => <td className="tabular border-b px-2.5 py-1.5 last:border-b-0">{children}</td>,
  };
  return (
    <div className="text-foreground/90 text-[15px] leading-relaxed">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
