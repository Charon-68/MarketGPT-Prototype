/**
 * White-label brand model (ADR-013). A brand is six values; applying one is a
 * CSS-variable swap on <html>, so every component, chart, the client portal and
 * the print report re-skin without a reload.
 */
export type Brand = {
  agencyName: string;
  logoDataUrl: string | null;
  primary: string; // any CSS colour
  accent: string;
  radius: number; // rem
  font: BrandFont;
};

export type BrandFont = "inter" | "geist" | "manrope" | "serif";

export const FONT_STACKS: Record<BrandFont, string> = {
  inter: "var(--font-inter)",
  geist: "var(--font-geist)",
  manrope: "var(--font-manrope)",
  serif: "var(--font-fraunces)",
};

export const BRAND_PRESETS: Record<string, Brand> = {
  marketgpt: {
    agencyName: "MarketGPT",
    logoDataUrl: null,
    primary: "#5b5bf0",
    accent: "#2cc5b4",
    radius: 0.75,
    font: "inter",
  },
  acme: {
    agencyName: "Acme Growth Co",
    logoDataUrl: null,
    primary: "#0f766e",
    accent: "#f59e0b",
    radius: 0.375,
    font: "geist",
  },
  saffron: {
    agencyName: "Saffron Digital",
    logoDataUrl: null,
    primary: "#e8590c",
    accent: "#7048e8",
    radius: 1.1,
    font: "manrope",
  },
};

export const DEFAULT_BRAND = BRAND_PRESETS.marketgpt;
export const BRAND_STORAGE_KEY = "marketgpt.brand.v1";

export function applyBrand(brand: Brand, root: HTMLElement = document.documentElement) {
  root.style.setProperty("--brand", brand.primary);
  root.style.setProperty("--brand-accent", brand.accent);
  root.style.setProperty("--radius", `${brand.radius}rem`);
  root.style.setProperty("--font-brand", FONT_STACKS[brand.font]);
}

export function loadBrand(): Brand {
  if (typeof window === "undefined") return DEFAULT_BRAND;
  try {
    const raw = window.localStorage.getItem(BRAND_STORAGE_KEY);
    if (!raw) return DEFAULT_BRAND;
    return { ...DEFAULT_BRAND, ...(JSON.parse(raw) as Partial<Brand>) };
  } catch {
    return DEFAULT_BRAND;
  }
}

export function saveBrand(brand: Brand) {
  window.localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(brand));
}

/** Inline script run before paint so a saved brand never flashes the default. */
export const BRAND_BOOT_SCRIPT = `(function(){try{var b=JSON.parse(localStorage.getItem('${BRAND_STORAGE_KEY}')||'null');if(!b)return;var r=document.documentElement.style;if(b.primary)r.setProperty('--brand',b.primary);if(b.accent)r.setProperty('--brand-accent',b.accent);if(b.radius)r.setProperty('--radius',b.radius+'rem');var f={inter:'var(--font-inter)',geist:'var(--font-geist)',manrope:'var(--font-manrope)',serif:'var(--font-fraunces)'};if(b.font&&f[b.font])r.setProperty('--font-brand',f[b.font]);}catch(e){}})();`;
