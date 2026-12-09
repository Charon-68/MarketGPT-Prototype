"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Bot } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/app/page-header";
import { ScopedLink } from "@/components/app/scoped-link";
import { RecommendationCard } from "@/components/advisor/recommendation-card";
import { WhatIfPanel } from "@/components/advisor/whatif-panel";
import { WhySection } from "@/components/advisor/why-section";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentClient } from "@/hooks/use-api";
import { useScope } from "@/hooks/use-scope";
import { apiGet, qs } from "@/lib/api";
import { currencySymbol } from "@/lib/format";
import type { Advice, Spend } from "@/lib/whatif";

type EvalsLite = { advisor?: { elasticity_mae?: number; elasticity_mae_unpooled?: number } | null };

export function AdvisorView() {
  const { client } = useScope();
  const c = useCurrentClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["advisor", client],
    queryFn: () => apiGet<Advice>(`/api/advisor${qs({ client })}`),
  });
  const { data: evals } = useQuery({ queryKey: ["evals"], queryFn: () => apiGet<EvalsLite>("/api/evals"), staleTime: Infinity });
  const adv = evals?.advisor;
  const mae =
    adv?.elasticity_mae != null && adv?.elasticity_mae_unpooled != null
      ? { pooled: adv.elasticity_mae, unpooled: adv.elasticity_mae_unpooled }
      : null;

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        eyebrow={c ? `${c.name} · ${c.goal}` : "Budget advisor"}
        title="Budget advisor"
        description={
          data
            ? `Where the next ${currencySymbol(data.currency).trim()} should go. Response curves fitted on daily ${data.outcome} vs spend, last 90 days.`
            : " "
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <ScopedLink href="/workspace/copilot">
              <Bot /> Ask the copilot
            </ScopedLink>
          </Button>
        }
      />

      {error && (
        <Card className="mb-6 flex-row items-center gap-3 border-[var(--critical)]/40 p-4 text-sm">
          <AlertCircle className="size-4 text-[var(--critical)]" />
          Could not load the advisor: {(error as Error).message}
        </Card>
      )}

      {isLoading || !data ? (
        <div className="space-y-4">
          <Skeleton className="h-52 rounded-xl" />
          <Skeleton className="h-[520px] rounded-xl" />
        </div>
      ) : (
        <AdvisorBody key={data.client_id} advice={data} mae={mae} />
      )}
    </div>
  );
}

function AdvisorBody({ advice, mae }: { advice: Advice; mae: { pooled: number; unpooled: number } | null }) {
  const current = () => Object.fromEntries(advice.curves.map((c) => [c.platform, c.current_spend])) as Spend;
  const [spend, setSpend] = useState<Spend>(current);
  const [budgetNeutral, setBudgetNeutral] = useState(true);

  return (
    <div className="space-y-4">
      <RecommendationCard
        advice={advice}
        onLoad={() => {
          setSpend({ ...current(), ...advice.proposed_spend });
          document.getElementById("whatif")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />
      <div id="whatif" className="scroll-mt-20">
        <WhatIfPanel
          advice={advice}
          spend={spend}
          onSpend={setSpend}
          budgetNeutral={budgetNeutral}
          onBudgetNeutral={(v) => {
            setBudgetNeutral(v);
            if (v) setSpend(current()); // re-anchor so the total really is today's budget
          }}
        />
      </div>
      <WhySection advice={advice} mae={mae} />
    </div>
  );
}
