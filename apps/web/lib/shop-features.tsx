'use client';

import { createContext, useContext } from 'react';
import { ALL_FEATURES_ON, ShopFeatures } from '@/lib/public-api';

/**
 * Which domain concepts the signed-in shop uses. An electronics seller keeps
 * warranty, grading and condition badges; a clothing brand turns them off and
 * the dashboard stops asking for fields it will never fill.
 *
 * Defaults to everything on so a page still renders while `/shops/me` loads.
 */
const FeaturesContext = createContext<ShopFeatures>(ALL_FEATURES_ON);

export function ShopFeaturesProvider({
  features,
  children,
}: {
  features: ShopFeatures | null;
  children: React.ReactNode;
}) {
  return (
    <FeaturesContext.Provider value={features ?? ALL_FEATURES_ON}>
      {children}
    </FeaturesContext.Provider>
  );
}

export function useFeatures(): ShopFeatures {
  return useContext(FeaturesContext);
}
