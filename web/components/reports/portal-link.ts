"use client";

import { toast } from "sonner";

import { apiGet, qs } from "@/lib/api";

export async function portalUrl(client: string) {
  const { token } = await apiGet<{ client_id: string; token: string }>(`/api/portal-token${qs({ client })}`);
  return `${window.location.origin}/portal/${token}`;
}

/** Fetch a signed read-only portal token for the client and copy the link. */
export async function copyPortalLink(client: string, clientName?: string) {
  try {
    const url = await portalUrl(client);
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Client portal link copied", {
        description: `${clientName ?? client}: read-only, signed link. Anyone with it can view this client's dashboard.`,
      });
    } catch {
      toast.message("Copy this client portal link", { description: url, duration: 12000 });
    }
    return url;
  } catch (e) {
    toast.error("Could not create a portal link", { description: (e as Error).message });
    return null;
  }
}
