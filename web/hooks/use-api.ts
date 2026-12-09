"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { scopeParams, useScope } from "@/hooks/use-scope";
import { apiGet, qs } from "@/lib/api";
import type { Client } from "@/lib/types";

export function useClients() {
  return useQuery({ queryKey: ["clients"], queryFn: () => apiGet<Client[]>("/api/clients"), staleTime: Infinity });
}

export function useCurrentClient() {
  const { client } = useScope();
  const { data } = useClients();
  return data?.find((c) => c.client_id === client);
}

/**
 * GET a scoped endpoint (client + date preset + platform filter from the URL).
 * `keepPrevious` holds the last result on screen while a new scope loads, so components stay
 * mounted across a client or date switch (the KPI odometer rolls instead of re-mounting).
 */
export function useScoped<T>(
  path: string,
  extra: Record<string, string | number | boolean | undefined> = {},
  enabled = true,
  { keepPrevious = false }: { keepPrevious?: boolean } = {},
) {
  const scope = useScope();
  const url = path + qs({ ...scopeParams(scope), ...extra });
  return useQuery({ queryKey: [url], queryFn: () => apiGet<T>(url), enabled, placeholderData: keepPrevious ? keepPreviousData : undefined });
}
