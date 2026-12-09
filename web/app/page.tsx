import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6">
      <div className="brand-glow pointer-events-none absolute inset-0" />
      <div className="relative max-w-2xl text-center">
        <p className="text-muted-foreground mb-4 text-sm tracking-wide uppercase">Concept build</p>
        <h1 className="text-gradient-brand text-5xl font-semibold tracking-tight">MarketGPT</h1>
        <p className="text-muted-foreground mt-4 text-lg">
          The AI marketing analyst agencies can trust: every number verified against the warehouse.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg">
            <Link href="/workspace">Open demo workspace</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
