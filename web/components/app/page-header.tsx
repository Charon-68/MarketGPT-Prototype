import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  className,
  descriptionClassName,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  /** e.g. a taller reserve for a description known to wrap to two lines on phones. */
  descriptionClassName?: string;
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow && <div className="text-muted-foreground mb-1 text-xs font-medium tracking-wide uppercase">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {/* min-h keeps one line reserved while a page's description waits for data (no layout shift). */}
        {description && <p className={cn("text-muted-foreground mt-1 min-h-5 text-sm", descriptionClassName)}>{description}</p>}
      </div>
      {/* shrink-0 + max-w-full: the actions keep their natural size and wrap to their own line when
          they don't fit, instead of squeezing beside a title whose width changes when data arrives. */}
      {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, hint, right }: { children: React.ReactNode; hint?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">{children}</h2>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      {right}
    </div>
  );
}
