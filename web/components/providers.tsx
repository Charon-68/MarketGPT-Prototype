"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useEffect, useState } from "react";

import { BrandProvider } from "@/components/brand/brand-provider";
import { onSnapshotMode, wakeApi } from "@/lib/api";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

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
          <TooltipProvider delayDuration={150}>
            {children}
            <Toaster richColors position="bottom-right" />
          </TooltipProvider>
        </BrandProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
