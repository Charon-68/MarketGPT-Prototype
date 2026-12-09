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
    const [path, existing] = href.split("?");
    if (existing) new URLSearchParams(existing).forEach((v, k) => keep.set(k, v));
    const q = keep.toString();
    return q ? `${path}?${q}` : path;
  };
}

export function ScopedLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const scoped = useScopedHref();
  return <Link href={scoped(href)} {...props} />;
}
