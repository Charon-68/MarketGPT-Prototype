import type { Metadata } from "next";
import { Fraunces, Geist, Geist_Mono, Inter, Manrope } from "next/font/google";

import { Providers } from "@/components/providers";
import { BRAND_BOOT_SCRIPT } from "@/lib/brand";
import { MOTION_BOOT_SCRIPT } from "@/lib/motion-boot";

import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });

// Link previews need absolute URLs. Production uses the public domain; a Vercel preview
// deployment points at itself so its own OG image is the one that renders.
const SITE_URL =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "https://market-gpt-prototype.vercel.app";
const SHARE_TITLE = "MarketGPT: the AI analyst for agencies that never makes up a number";
const SHARE_DESCRIPTION =
  "Meta, Google Ads and TikTok in one checked warehouse. Ask in plain English; every number is bound to the SQL that produced it. Concept build.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  openGraph: { type: "website", siteName: "MarketGPT", title: SHARE_TITLE, description: SHARE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESCRIPTION },
  title: {
    default: "MarketGPT: the AI analyst agencies can trust",
    template: "%s · MarketGPT",
  },
  description:
    "Unify Meta, Google and TikTok ads data, ask questions in plain English, and get answers where every number is verified against the warehouse. Concept build.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${geist.variable} ${geistMono.variable} ${manrope.variable} ${fraunces.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BRAND_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
