"use client";

import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/page-header";
import { Dropzone } from "@/components/upload/dropzone";
import { MappingStep, type MappingState } from "@/components/upload/mapping-step";
import { ResultsStep } from "@/components/upload/results-step";
import type { ConfirmResponse, UploadResponse } from "@/components/upload/types";
import { useClients } from "@/hooks/use-api";
import { useScope } from "@/hooks/use-scope";
import { apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DUR, EASE } from "@/lib/motion";

type Step = "upload" | "map" | "results";
const STEPS: { key: Step; label: string }[] = [
  { key: "upload", label: "Upload" },
  { key: "map", label: "Map columns" },
  { key: "results", label: "Review" },
];

/** Forward slides in from the right, back from the left: 16px and a fade, no blur. */
const STEP_MOTION = {
  enter: (d: number) => ({ x: 16 * d, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: -16 * d, opacity: 0 }),
};

export function UploadView() {
  const scope = useScope();
  const { data: clients = [] } = useClients();
  // The step and the direction we moved in (+1 forward, -1 back), so the next step slides in
  // from the side we're travelling towards.
  const [[step, dir], setNav] = useState<[Step, number]>(["upload", 1]);
  const setStep = (next: Step) =>
    setNav(([cur]) => [next, STEPS.findIndex((s) => s.key === next) >= STEPS.findIndex((s) => s.key === cur) ? 1 : -1]);
  const [upload, setUpload] = useState<UploadResponse | null>(null);
  const [mapping, setMapping] = useState<MappingState>({});
  const [client, setClient] = useState(scope.client);
  const [platform, setPlatform] = useState("");
  const [result, setResult] = useState<ConfirmResponse | null>(null);
  const [busyLabel, setBusyLabel] = useState<string>();

  const up = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiPost<UploadResponse>("/api/upload", fd);
    },
    onSuccess: (d) => {
      setUpload(d);
      setMapping(Object.fromEntries(d.mapping.map((m) => [m.source_col, { target: m.target_col, method: m.method, confidence: m.confidence }])));
      setPlatform(d.platform_guess ?? "");
      setStep("map");
    },
    onError: (e: Error) => toast.error("Upload failed", { description: e.message }),
  });

  const confirm = useMutation({
    mutationFn: () =>
      apiPost<ConfirmResponse>("/api/upload/confirm", {
        upload_id: upload!.upload_id,
        client_id: client,
        platform,
        mapping: Object.fromEntries(Object.entries(mapping).map(([k, v]) => [k, v.target])),
      }),
    onSuccess: (d) => {
      setResult(d);
      setStep("results");
      toast.success(`${d.stats.loaded.toLocaleString("en-US")} rows normalised`, { description: d.reconciles ? "Row counts reconcile." : "Row counts do not reconcile." });
    },
    onError: (e: Error) => toast.error("Could not normalise the file", { description: e.message }),
  });

  const loadSample = async (file: string, sampleClient: string) => {
    try {
      setBusyLabel(`Loading ${file}…`);
      const res = await fetch(`/samples/${file}`);
      if (!res.ok) throw new Error(`sample not found (${res.status})`);
      const blob = await res.blob();
      setClient(sampleClient);
      up.mutate(new File([blob], file, { type: "text/csv" }));
    } catch (e) {
      toast.error("Could not load the sample", { description: (e as Error).message });
    } finally {
      setBusyLabel(undefined);
    }
  };

  const reset = () => {
    setStep("upload");
    setUpload(null);
    setResult(null);
    setMapping({});
    up.reset();
    confirm.reset();
  };

  const current = clients.find((c) => c.client_id === client);
  const idx = STEPS.findIndex((s) => s.key === step);

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        eyebrow="Data · bring your own export"
        title="Upload a CSV"
        description="Map any ad-platform export to the common schema, then see the same checks and KPIs the warehouse gets. Session only, nothing is persisted."
      />

      <ol className="mb-5 flex items-center gap-2 text-sm" aria-label="Progress">
        {STEPS.map((s, i) => {
          const done = i < idx;
          const active = i === idx;
          return (
            <li key={s.key} className="flex items-center gap-2">
              {i > 0 && <span className={cn("h-px w-6 sm:w-10", done || active ? "bg-foreground/40" : "bg-border")} />}
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border text-xs font-medium transition-colors",
                  active && "border-[var(--brand)] bg-[var(--brand)] text-white",
                  done && "bg-foreground text-background border-transparent",
                  !done && !active && "text-muted-foreground",
                )}
                aria-current={active ? "step" : undefined}
              >
                {done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className={cn("hidden sm:inline", active ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
            </li>
          );
        })}
      </ol>

      <AnimatePresence mode="wait" initial={false} custom={dir}>
        <motion.div
          key={step}
          custom={dir}
          variants={STEP_MOTION}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: DUR.quick, ease: EASE.out }}
        >
          {step === "upload" && <Dropzone onFile={(f) => up.mutate(f)} onSample={loadSample} busy={up.isPending || !!busyLabel} busyLabel={busyLabel ?? "Detecting platform and mapping columns…"} />}
          {step === "map" && upload && (
            <MappingStep
              upload={upload}
              mapping={mapping}
              setMapping={setMapping}
              client={client}
              setClient={setClient}
              platform={platform}
              setPlatform={setPlatform}
              clients={clients}
              onConfirm={() => confirm.mutate()}
              onBack={reset}
              confirming={confirm.isPending}
            />
          )}
          {step === "results" && result && (
            <ResultsStep res={result} currency={current?.reporting_currency ?? "USD"} clientName={current?.name ?? client} onReset={reset} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
