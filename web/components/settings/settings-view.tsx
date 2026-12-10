"use client";

import { Check, ExternalLink, ImageUp, Link2, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { MorphButton } from "@/components/app/morph-button";
import { PageHeader } from "@/components/app/page-header";
import { clientColor } from "@/components/app/topbar";
import { useBrand } from "@/components/brand/brand-provider";
import { BrandPreview } from "@/components/settings/brand-preview";
import { copyPortalLink, portalUrl } from "@/components/reports/portal-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { useClients } from "@/hooks/use-api";
import { type Brand, BRAND_PRESETS, type BrandFont, DEFAULT_BRAND, FONT_STACKS } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { shake } from "@/lib/shake";
import { useDelayedBusy } from "@/hooks/use-delayed-busy";

const FONT_LABEL: Record<BrandFont, string> = { inter: "Inter", geist: "Geist", manrope: "Manrope", serif: "Fraunces (serif)" };
const MAX_LOGO_BYTES = 400_000;

export function SettingsView() {
  const { brand, setBrand, resetBrand } = useBrand();
  const update = (patch: Partial<Brand>) => setBrand({ ...brand, ...patch });

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader
        eyebrow="Settings"
        title="White-label brand"
        description="Your agency's name, logo, colours, corners and type. Applies instantly across the workspace, the client portal and printed reports."
        actions={
          // Alone in the header, quiet until hovered, and undoable: no confirm dialog needed.
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-[var(--critical)]"
            onClick={() => {
              if (JSON.stringify(brand) === JSON.stringify(DEFAULT_BRAND)) {
                toast("Already on the MarketGPT defaults");
                return;
              }
              const previous = { ...brand }; // kept in memory for Undo
              resetBrand();
              toast.success("Brand reset to MarketGPT defaults", {
                action: { label: "Undo", onClick: () => setBrand(previous) },
              });
            }}
          >
            <RotateCcw /> Reset brand
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Card className="gap-3 px-4 py-4">
            <div>
              <h2 className="text-sm font-semibold">Presets</h2>
              <p className="text-muted-foreground text-xs">Start from a look, then fine-tune below.</p>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {Object.entries(BRAND_PRESETS).map(([id, p]) => {
                const active = sameLook(brand, p);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBrand({ ...p })}
                    className={cn(
                      "group bg-background/40 hover:bg-muted/50 relative min-w-0 overflow-hidden rounded-xl border p-2 text-left transition-[background-color,box-shadow] sm:p-3",
                      active && "ring-2 ring-[var(--brand)]",
                    )}
                    style={{ fontFamily: FONT_STACKS[p.font] }}
                    aria-pressed={active}
                  >
                    <div
                      className="mb-2 h-10 w-full sm:mb-3 sm:h-14"
                      style={{
                        borderRadius: `${p.radius * 0.8}rem`,
                        background: `linear-gradient(135deg, ${p.primary}, color-mix(in oklch, ${p.primary} 50%, ${p.accent}) 60%, ${p.accent})`,
                      }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold sm:text-sm">{p.agencyName}</span>
                      {active && <Check className="size-4 shrink-0 text-[var(--brand)]" aria-label="active" />}
                    </div>
                    <div className="text-muted-foreground mt-0.5 hidden items-center gap-1.5 text-[11px] sm:flex">
                      <Swatch c={p.primary} />
                      <Swatch c={p.accent} />
                      <span className="ml-1">{FONT_LABEL[p.font]}</span>
                      <span>· {p.radius}rem</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="gap-5 px-4 py-4">
            <div>
              <h2 className="text-sm font-semibold">Identity</h2>
              <p className="text-muted-foreground text-xs">Shown in the sidebar, the client portal header and the report letterhead.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="agency-name">Agency name</Label>
                <Input
                  id="agency-name"
                  value={brand.agencyName}
                  maxLength={40}
                  onChange={(e) => update({ agencyName: e.target.value })}
                  placeholder="Your agency"
                />
              </div>
              <LogoField brand={brand} onChange={(logoDataUrl) => update({ logoDataUrl })} />
            </div>
          </Card>

          <Card className="gap-5 px-4 py-4">
            <div>
              <h2 className="text-sm font-semibold">Look and feel</h2>
              <p className="text-muted-foreground text-xs">
                Primary drives buttons, focus rings and highlights; accent tints gradients. Platform chart colours stay fixed so
                Meta, Google and TikTok always look the same.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <ColorField key={`p-${brand.primary}`} id="primary" label="Primary colour" value={brand.primary} onChange={(primary) => update({ primary })} />
              <ColorField key={`a-${brand.accent}`} id="accent" label="Accent colour" value={brand.accent} onChange={(accent) => update({ accent })} />
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label>Corner radius</Label>
                  <span className="tabular text-muted-foreground text-xs">{brand.radius.toFixed(2)}rem</span>
                </div>
                <Slider min={0} max={1.4} step={0.05} value={[brand.radius]} onValueChange={([radius]) => update({ radius })} aria-label="Corner radius" />
                <div className="text-muted-foreground flex justify-between text-[10px]">
                  <span>Sharp</span>
                  <span>Round</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="font">Typeface</Label>
                <Select value={brand.font} onValueChange={(v) => update({ font: v as BrandFont })}>
                  <SelectTrigger id="font" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(FONT_STACKS) as BrandFont[]).map((f) => (
                      <SelectItem key={f} value={f}>
                        <span style={{ fontFamily: FONT_STACKS[f] }}>{FONT_LABEL[f]}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <BrandPreview />
        </div>
      </div>

      <PortalLinks />
    </div>
  );
}

function sameLook(a: Brand, b: Brand) {
  return (
    a.agencyName === b.agencyName &&
    a.primary.toLowerCase() === b.primary.toLowerCase() &&
    a.accent.toLowerCase() === b.accent.toLowerCase() &&
    a.radius === b.radius &&
    a.font === b.font
  );
}

function Swatch({ c }: { c: string }) {
  return <span className="inline-block size-3 rounded-full border border-black/10" style={{ background: c }} />;
}

function ColorField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [touched, setTouched] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const hex = /^#[0-9a-f]{6}$/i;
  const valid = hex.test(draft);
  const showError = touched && !valid;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div ref={row} className="flex items-center gap-2">
        <label
          className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-lg border shadow-sm"
          style={{ background: hex.test(value) ? value : undefined }}
          title="Pick a colour"
        >
          <input
            type="color"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={hex.test(value) ? value : "#5b5bf0"}
            onChange={(e) => onChange(e.target.value)}
            aria-label={`${label} picker`}
          />
        </label>
        <Input
          id={id}
          value={draft}
          spellCheck={false}
          className={cn("font-mono uppercase", !valid && "border-[var(--critical)]")}
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            setDraft(v);
            if (hex.test(v)) onChange(v);
          }}
          onBlur={() => {
            // Judge the value when the person leaves the field, not on every keystroke.
            setTouched(true);
            if (!valid) shake(row.current);
          }}
          aria-invalid={!valid}
          aria-describedby={showError ? `${id}-error` : undefined}
        />
      </div>
      {showError && (
        <p id={`${id}-error`} role="alert" className="text-[11px] text-[var(--critical)]">
          Use a six-digit hex colour, like #5B5BF0. The last valid colour stays applied.
        </p>
      )}
    </div>
  );
}

function LogoField({ brand, onChange }: { brand: Brand; onChange: (v: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [tooLarge, setTooLarge] = useState(false);
  const [reading, setReading] = useState(false);
  const spin = useDelayedBusy(reading);
  return (
    <div className="space-y-1.5">
      <Label>Logo</Label>
      <div ref={row} className="flex items-center gap-2">
        <div className="bg-muted/50 flex h-8 min-w-8 items-center justify-center overflow-hidden rounded-lg border px-1">
          {brand.logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logoDataUrl} alt="Agency logo" className="h-6 w-auto" />
          ) : (
            <span className="text-muted-foreground text-[10px]">none</span>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={() => input.current?.click()} disabled={reading}>
          {spin ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ImageUp />}
          {reading ? "Reading logo…" : brand.logoDataUrl ? "Replace logo" : "Upload logo"}
        </Button>
        {brand.logoDataUrl && (
          <Button variant="ghost" size="icon-sm" onClick={() => onChange(null)} aria-label="Remove logo">
            <Trash2 />
          </Button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/svg+xml,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > MAX_LOGO_BYTES) {
              setTooLarge(true);
              shake(row.current);
              toast.error("Logo is too large", { description: "Use an image under 400 KB (it is stored in this browser)." });
              return;
            }
            setTooLarge(false);
            setReading(true);
            const reader = new FileReader();
            reader.onload = () => {
              setReading(false);
              onChange(String(reader.result));
              toast.success("Logo updated");
            };
            reader.onerror = () => {
              setReading(false);
              toast.error("Could not read that file");
            };
            reader.readAsDataURL(file);
          }}
        />
      </div>
      <p role={tooLarge ? "alert" : undefined} className={cn("text-[11px]", tooLarge ? "text-[var(--critical)]" : "text-muted-foreground")}>
        {tooLarge ? "That file is over 400 KB. " : ""}PNG, SVG, JPG or WebP under 400 KB. Stored in this browser only.
      </p>
    </div>
  );
}

function PortalLinks() {
  const { data: clients, isLoading } = useClients();
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <Card className="mt-4 gap-0 py-0">
      <div className="border-b px-4 py-3">
        <h2 className="text-sm font-semibold">Client portal links</h2>
        <p className="text-muted-foreground text-xs">
          Each link is signed for one client and read-only: KPIs, trend, platform split and the latest verified summary. No
          internal tools, no other clients.
        </p>
      </div>
      <ul className="divide-y">
        {isLoading &&
          Array.from({ length: 4 }).map((_, i) => (
            <li key={i} className="px-4 py-3">
              <Skeleton className="h-6 w-full" />
            </li>
          ))}
        {(clients ?? []).map((c) => (
          <li key={c.client_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white"
              style={{ background: clientColor(c.client_id) }}
            >
              {c.name[0]}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{c.name}</div>
              <div className="text-muted-foreground truncate text-xs">
                {c.type ?? c.goal} · {c.reporting_currency}
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Open ${c.name} portal`}
                disabled={busy === c.client_id}
                onClick={async () => {
                  const w = window.open("about:blank", "_blank");
                  try {
                    const url = await portalUrl(c.client_id);
                    if (w) w.location.href = url;
                    else window.location.href = url;
                  } catch (e) {
                    w?.close();
                    toast.error("Could not open the portal", { description: (e as Error).message });
                  }
                }}
              >
                <ExternalLink /> <span className="hidden sm:inline">Open</span>
              </Button>
              <MorphButton
                icon={<Link2 />}
                label={
                  <>
                    Copy<span className="hidden sm:inline"> link</span>
                  </>
                }
                busyLabel="Copying…"
                doneLabel="Copied"
                run={async () => {
                  setBusy(c.client_id);
                  try {
                    return await copyPortalLink(c.client_id, c.name);
                  } finally {
                    setBusy(null);
                  }
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
