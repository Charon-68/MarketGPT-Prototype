import { connection } from "next/server";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { Suspense } from "react";

import { AppSidebar } from "@/components/app/app-sidebar";
import { Topbar } from "@/components/app/topbar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";

// The whole workspace reads URL state (client / range / platforms), so it renders
// inside one Suspense boundary; the prerendered shell is the skeleton below (ADR-019).
// RequestTime makes that boundary render on the server per request (ADR-025): without
// it the static prerender bails out to client rendering, the HTML holds only the
// skeleton, and phones paint nothing until all the JS has run.
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <NuqsAdapter>
      <Suspense fallback={<ShellSkeleton />}>
        <RequestTime>
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="min-w-0">
              <Topbar />
              <div className="flex-1 p-4 md:p-6">{children}</div>
            </SidebarInset>
          </SidebarProvider>
        </RequestTime>
      </Suspense>
    </NuqsAdapter>
  );
}

async function RequestTime({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-svh">
      <div className="bg-sidebar hidden w-64 border-r p-4 md:block">
        <Skeleton className="h-8 w-40" />
        <div className="mt-8 space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1 p-6">
        <Skeleton className="h-8 w-72" />
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      </div>
    </div>
  );
}
