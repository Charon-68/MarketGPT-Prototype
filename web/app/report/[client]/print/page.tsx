import { Suspense } from "react";

import { PrintReport } from "@/components/reports/print-report";

export const metadata = { title: "Weekly report (print)", robots: { index: false, follow: false } };

// Outside the workspace layout: no sidebar, white paper, A4-friendly. The client id
// comes from the dynamic segment, read client-side under this Suspense boundary.
export default function PrintReportPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#ececf0]" />}>
      <PrintReport />
    </Suspense>
  );
}
