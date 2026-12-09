import { cn } from "@/lib/utils";

/**
 * Neutral platform glyphs (not the platforms' trademarked logos): a coloured
 * dot-in-square in the platform's fixed series colour plus its initial.
 */
export function PlatformIcon({ platform, className }: { platform: string; className?: string }) {
  const letter = { meta: "M", google: "G", tiktok: "T" }[platform] ?? "?";
  return (
    <span
      aria-hidden
      className={cn("inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] text-[9px] font-bold text-white", className)}
      style={{ background: `var(--series-${platform}, var(--muted-foreground))` }}
    >
      {letter}
    </span>
  );
}

export function PlatformDot({ platform, className }: { platform: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-full", className)}
      style={{ background: `var(--series-${platform}, var(--muted-foreground))` }}
    />
  );
}
