import type { NextConfig } from "next";

// The deployed API (render.yaml). A Vercel build with NEXT_PUBLIC_API_URL missing or blank
// uses it, so a blank dashboard field can't point the site at itself (it did on the
// first deploy). Local builds keep the localhost default in lib/api.ts.
const RENDER_API = "https://marketgpt-api.onrender.com";
const apiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() || (process.env.VERCEL ? RENDER_API : "");

const nextConfig: NextConfig = {
  env: apiUrl ? { NEXT_PUBLIC_API_URL: apiUrl } : {},
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
