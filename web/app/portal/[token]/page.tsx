import { Suspense } from "react";

import { PortalView } from "@/components/portal/portal-view";

export const metadata = { title: "Client portal", robots: { index: false, follow: false } };

// Read-only client portal: outside the workspace layout, no sidebar, no internal tools.
export default function PortalPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <PortalView />
    </Suspense>
  );
}
