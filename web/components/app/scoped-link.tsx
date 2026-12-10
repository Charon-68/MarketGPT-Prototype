"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";

const SCOPE_KEYS = ["client", "preset", "platforms"];

/** Build an href that carries the current workspace scope (client, range, platforms). */
export function useScopedHref() {
  const sp = useSearchParams();
  return (href: string) => {
    const keep = new URLSearchParams();
    for (const k of SCOPE_KEYS) {
      const v = sp.get(k);
      if (v) keep.set(k, v);
    }
    // The query goes before any #hash, or the browser reads it as part of the hash.
    const [beforeHash, hash] = href.split("#");
    const [path, existing] = beforeHash.split("?");
    if (existing) new URLSearchParams(existing).forEach((v, k) => keep.set(k, v));
    const q = keep.toString();
    return `${path}${q ? `?${q}` : ""}${hash !== undefined ? `#${hash}` : ""}`;
  };
}

export function ScopedLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const scoped = useScopedHref();
  return <Link href={scoped(href)} {...props} />;
}
