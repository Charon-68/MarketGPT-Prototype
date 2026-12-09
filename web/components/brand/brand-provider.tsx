"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

import { applyBrand, type Brand, DEFAULT_BRAND, loadBrand, saveBrand } from "@/lib/brand";

type BrandContextValue = {
  brand: Brand;
  setBrand: (brand: Brand) => void;
  resetBrand: () => void;
};

const BrandContext = createContext<BrandContextValue | null>(null);

export function BrandProvider({ children }: { children: React.ReactNode }) {
  const [brand, setBrandState] = useState<Brand>(DEFAULT_BRAND);

  useEffect(() => {
    const saved = loadBrand();
    setBrandState(saved);
    applyBrand(saved);
  }, []);

  const setBrand = useCallback((next: Brand) => {
    setBrandState(next);
    applyBrand(next);
    saveBrand(next);
  }, []);

  const resetBrand = useCallback(() => setBrand(DEFAULT_BRAND), [setBrand]);

  return (
    <BrandContext.Provider value={{ brand, setBrand, resetBrand }}>{children}</BrandContext.Provider>
  );
}

export function useBrand() {
  const ctx = useContext(BrandContext);
  if (!ctx) throw new Error("useBrand must be used inside BrandProvider");
  return ctx;
}
