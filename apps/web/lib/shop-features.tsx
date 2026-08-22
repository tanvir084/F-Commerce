'use client';

import { createContext, useContext } from 'react';
import { ALL_FEATURES_ON, ShopFeatures } from '@/lib/public-api';

/**
 * The signed-in shop's own settings, shared with every dashboard page so a
 * form never has to re-fetch /shops/me just to know how this shop works.
 *
 * `features` says which domain concepts the shop uses — an electronics seller
 * keeps warranty, grading and condition badges; a clothing brand turns them
 * off and the dashboard stops asking for fields it will never fill.
 */
export interface ShopConfig {
  features: ShopFeatures;
  /** Shop-wide pickup discount in poisha; a product may override it. */
  pickupDiscountPoisha: number;
}

const DEFAULT_CONFIG: ShopConfig = {
  features: ALL_FEATURES_ON,
  pickupDiscountPoisha: 0,
};

const ShopConfigContext = createContext<ShopConfig>(DEFAULT_CONFIG);

export function ShopFeaturesProvider({
  features,
  pickupDiscountPoisha,
  children,
}: {
  features: ShopFeatures | null;
  pickupDiscountPoisha?: number | null;
  children: React.ReactNode;
}) {
  return (
    <ShopConfigContext.Provider
      value={{
        features: features ?? ALL_FEATURES_ON,
        pickupDiscountPoisha: pickupDiscountPoisha ?? 0,
      }}
    >
      {children}
    </ShopConfigContext.Provider>
  );
}

export function useShopConfig(): ShopConfig {
  return useContext(ShopConfigContext);
}

export function useFeatures(): ShopFeatures {
  return useContext(ShopConfigContext).features;
}
