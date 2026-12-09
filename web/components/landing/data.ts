"use client";

import { useQuery } from "@tanstack/react-query";

import type { Report } from "@/components/reports/types";
import { apiGet } from "@/lib/api";
import type { Overview } from "@/lib/types";

export type EvalSummary = {
  timestamp: string;
  anomaly: { precision: number; recall: number; f1: number; labelled: number; detected: number; alerts: number };
  advisor: { mae: number; maeUnpooled: number; ciCoverage: number; harmful: number; fits: number };
  live: boolean;
};

/**
 * Last measured results, copied from api/evals/results/{anomaly,advisor}_latest.json
 * (run 2026-12-09 19:32 UTC). Used only when the API can't be reached; the live /api/evals wins.
 */
export const MEASURED_EVALS: EvalSummary = {
  timestamp: "2026-12-09T19:32:50+00:00",
  anomaly: { precision: 0.765, recall: 1.0, f1: 0.867, labelled: 6, detected: 6, alerts: 17 },
  advisor: { mae: 0.074, maeUnpooled: 0.195, ciCoverage: 0.9, harmful: 0, fits: 10 },
  live: false,
};

type RawEvals = {
  anomaly?: { timestamp: string; precision: number; recall: number; f1: number; labelled: number; alerts: number; per_anomaly?: { detected: boolean }[] } | null;
  advisor?: {
    timestamp: string;
    elasticity_mae: number;
    elasticity_mae_unpooled: number;
    ci_coverage: number;
    harmful_recommendations: number;
    fits?: unknown[];
  } | null;
};

export function useEvals() {
  return useQuery({
    queryKey: ["landing-evals"],
    staleTime: Infinity,
    retry: 0,
    queryFn: async (): Promise<EvalSummary> => {
      try {
        const e = await apiGet<RawEvals>("/api/evals");
        if (!e.anomaly || !e.advisor) return MEASURED_EVALS;
        return {
          timestamp: e.advisor.timestamp ?? e.anomaly.timestamp,
          anomaly: {
            precision: e.anomaly.precision,
            recall: e.anomaly.recall,
            f1: e.anomaly.f1,
            labelled: e.anomaly.labelled,
            detected: e.anomaly.per_anomaly?.filter((a) => a.detected).length ?? Math.round(e.anomaly.recall * e.anomaly.labelled),
            alerts: e.anomaly.alerts,
          },
          advisor: {
            mae: e.advisor.elasticity_mae,
            maeUnpooled: e.advisor.elasticity_mae_unpooled,
            ciCoverage: e.advisor.ci_coverage,
            harmful: e.advisor.harmful_recommendations,
            fits: e.advisor.fits?.length ?? MEASURED_EVALS.advisor.fits,
          },
          live: true,
        };
      } catch {
        return MEASURED_EVALS;
      }
    },
  });
}

export function useDemoOverview() {
  return useQuery({
    queryKey: ["landing-overview"],
    retry: 0,
    queryFn: () => apiGet<Overview>("/api/overview?client=lumen&preset=last_30d"),
  });
}

export function useDemoReport() {
  return useQuery({ queryKey: ["report", "lumen"], retry: 0, queryFn: () => apiGet<Report>("/api/report?client=lumen") });
}

type Recon = { series: { orders: number; claimed_total: number }[] };

/** Platform-claimed conversions as a share of first-party orders (Lumen, all weeks). */
export function useOverclaim() {
  return useQuery({
    queryKey: ["landing-recon"],
    retry: 0,
    queryFn: async () => {
      const r = await apiGet<Recon>("/api/reconciliation?client=lumen");
      const orders = r.series.reduce((s, w) => s + (w.orders ?? 0), 0);
      const claimed = r.series.reduce((s, w) => s + (w.claimed_total ?? 0), 0);
      return orders ? { ratio: claimed / orders, weeks: r.series.length } : null;
    },
  });
}

type Dq = {
  summary: { checks: number; passing: number; errors: number; warnings: number; info: number };
  checks: { check_name: string; severity: string; platform: string | null; failed_rows: number; details?: { resolution?: string } }[];
};

export function useDq() {
  return useQuery({ queryKey: ["landing-dq"], retry: 0, queryFn: () => apiGet<Dq>("/api/dq?client=lumen") });
}
