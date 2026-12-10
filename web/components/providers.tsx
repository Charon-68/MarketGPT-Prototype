"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig, MotionGlobalConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import { Suspense, useEffect, useState } from "react";

import { BrandProvider } from "@/components/brand/brand-provider";
import { GlassLight } from "@/components/glass/glass-light";
import { Starfield } from "@/components/glass/starfield";
import { onSnapshotMode, wakeApi } from "@/lib/api";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

// ?static renders every animation at its end state (README screenshots). Set at module load:
// child components start their animations before any parent effect would run.
if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("static")) {
  MotionGlobalConfig.skipAnimations = true;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: 1 },
        },
      }),
  );
  useEffect(() => {
    // Start waking the (possibly asleep) API as soon as any page loads; when it comes
    // back after serving snapshots, replace snapshot data with live data.
    void wakeApi();
    let wasSnapshot = false;
    return onSnapshotMode((v) => {
      if (wasSnapshot && !v) void queryClient.invalidateQueries();
      wasSnapshot = v;
    });
  }, [queryClient]);
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <BrandProvider>
          <MotionConfig reducedMotion="user">
            <TooltipProvider delayDuration={500} skipDelayDuration={300}>
              {/* usePathname() needs a Suspense boundary under Cache Components. */}
              <Suspense fallback={null}>
                <Starfield />
              </Suspense>
              <GlassLight />
              {children}
              <Toaster richColors position="bottom-right" />
            </TooltipProvider>
          </MotionConfig>
        </BrandProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
