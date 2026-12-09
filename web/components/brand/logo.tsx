"use client";

import { useBrand } from "@/components/brand/brand-provider";
import { cn } from "@/lib/utils";

/** The agency's mark: uploaded logo if present, otherwise a generated monogram. */
export function BrandMark({ className, size = 28 }: { className?: string; size?: number }) {
  const { brand } = useBrand();
  if (brand.logoDataUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={brand.logoDataUrl} alt={brand.agencyName} style={{ height: size }} className={cn("w-auto", className)} />;
  }
  const initials = brand.agencyName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[calc(var(--radius)*0.8)] font-semibold text-white shadow-sm",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: "linear-gradient(135deg, var(--brand), color-mix(in oklch, var(--brand) 55%, var(--brand-accent)))",
      }}
    >
      {initials || "M"}
      <span className="absolute inset-0 bg-gradient-to-b from-white/25 to-transparent" />
    </span>
  );
}

export function BrandName({ className }: { className?: string }) {
  const { brand } = useBrand();
  return <span className={cn("font-semibold tracking-tight", className)}>{brand.agencyName}</span>;
}
