"use client";

import { FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { useRef, useState } from "react";

import { PlatformIcon } from "@/components/app/platform-icon";
import { SAMPLES } from "@/components/upload/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useDelayedBusy } from "@/hooks/use-delayed-busy";

const MAX_BYTES = 5 * 1024 * 1024;

export function Dropzone({
  onFile,
  onSample,
  busy,
  busyLabel,
}: {
  onFile: (f: File) => void;
  onSample: (file: string, client: string) => void;
  busy: boolean;
  busyLabel?: string;
}) {
  const spin = useDelayedBusy(busy);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const take = (f?: File | null) => {
    if (!f) return;
    if (!/\.(csv|tsv|txt)$/i.test(f.name)) return setErr("Upload a .csv export (comma, semicolon or tab separated).");
    if (f.size > MAX_BYTES) return setErr("That file is over the 5 MB limit for a session upload.");
    setErr(null);
    onFile(f);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload a CSV file"
        onClick={() => !busy && input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!busy) take(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "group bg-card relative flex min-h-[300px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
          over ? "border-[var(--brand)] bg-[color-mix(in_oklch,var(--brand)_7%,var(--card))]" : "hover:border-foreground/25",
          busy && "pointer-events-none",
        )}
      >
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(60%_60%_at_50%_45%,black,transparent)]" />
        <div className="relative flex flex-col items-center">
          <div
            className={cn(
              "bg-muted/60 mb-4 flex size-12 items-center justify-center rounded-xl border transition-transform",
              over && "scale-110 border-[var(--brand)]",
            )}
          >
            {spin ? <Loader2 className="size-5 animate-spin motion-reduce:animate-none" /> : <UploadCloud className="size-5" />}
          </div>
          <div className="text-base font-medium">{busy ? (busyLabel ?? "Reading your file…") : over ? "Drop to upload" : "Drop a CSV export here"}</div>
          <p className="text-muted-foreground mt-1 max-w-md text-sm">
            Any Meta, Google Ads or TikTok export, or your own spreadsheet. We detect the platform and propose a column mapping you can edit.
          </p>
          {!busy && (
            <Button
              size="sm"
              variant="outline"
              className="mt-5"
              onClick={(e) => {
                e.stopPropagation();
                input.current?.click();
              }}
            >
              <FileSpreadsheet /> Choose file
            </Button>
          )}
          <p className="text-muted-foreground mt-4 text-[11px]">Up to 5 MB · held in this session only, never written to the warehouse</p>
          {err && <p className="mt-2 text-xs text-[var(--critical)]">{err}</p>}
        </div>
        <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" onChange={(e) => take(e.target.files?.[0])} />
      </div>

      <Card className="gap-3 p-4">
        <div>
          <div className="text-sm font-semibold">Try a sample</div>
          <p className="text-muted-foreground text-xs">Two messy real-world shapes. Nothing to download.</p>
        </div>
        {SAMPLES.map((s) => (
          <button
            key={s.file}
            disabled={busy}
            onClick={() => onSample(s.file, s.client)}
            className="hover:bg-muted/50 group/s flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:opacity-50"
          >
            <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg border">
              {s.file.includes("tiktok") ? <PlatformIcon platform="tiktok" /> : <FileSpreadsheet className="size-4" />}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium">{s.title}</div>
              <div className="text-muted-foreground text-xs">{s.blurb}</div>
              <div className="text-muted-foreground/80 mt-1 truncate font-mono text-[11px]">{s.file}</div>
            </div>
          </button>
        ))}
        <div className="text-muted-foreground mt-auto border-t pt-3 text-[11px] leading-relaxed">
          Mapping runs in three passes: header <b className="text-foreground font-medium">fingerprint</b> of known exports, <b className="text-foreground font-medium">fuzzy</b> synonym match, then an{" "}
          <b className="text-foreground font-medium">LLM</b> suggestion for anything still unmapped.
        </div>
      </Card>
    </div>
  );
}
