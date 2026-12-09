"use client";

import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Composer({
  onSubmit,
  onStop,
  busy,
  placeholder,
  footer,
  autoFocus,
}: {
  onSubmit: (q: string) => void;
  onStop: () => void;
  busy: boolean;
  placeholder: string;
  footer?: React.ReactNode;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  // Focus on desktop only: on phones it would pop the keyboard over the starter questions.
  useEffect(() => {
    if (autoFocus && window.matchMedia("(pointer: fine)").matches) ref.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const submit = () => {
    const q = value.trim();
    if (q.length < 2 || busy) return;
    onSubmit(q);
    setValue("");
  };

  return (
    <form
      className={cn("bg-card focus-within:border-ring/70 focus-within:ring-ring/20 relative rounded-2xl border shadow-lg shadow-black/5 transition-shadow focus-within:ring-3 dark:glass-float dark:border-transparent", busy && "glass-working")}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor="copilot-input" className="sr-only">
        Ask the copilot
      </label>
      <textarea
        id="copilot-input"
        ref={ref}
        rows={1}
        value={value}
        maxLength={500}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={placeholder}
        className="placeholder:text-muted-foreground block max-h-[200px] min-h-[52px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-relaxed outline-none"
      />
      <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
        <div className="text-muted-foreground flex min-w-0 items-center gap-3 text-xs">{footer}</div>
        {busy ? (
          <Button type="button" size="icon-sm" variant="secondary" onClick={onStop} aria-label="Stop generating">
            <Square className="size-3 fill-current" />
          </Button>
        ) : (
          <Button type="submit" size="icon-sm" disabled={value.trim().length < 2} aria-label="Send question" className="rounded-lg">
            <ArrowUp />
          </Button>
        )}
      </div>
    </form>
  );
}
