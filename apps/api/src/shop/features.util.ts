import {
  DEFAULT_FEATURES,
  ShopDocument,
  ShopFeatures,
  TrustBadgeIcon,
} from '../schemas';

export interface TrustBadge {
  icon: TrustBadgeIcon;
  text: string;
}

/** Stored features merged over the defaults, so a partial object is safe. */
export function resolveFeatures(shop: ShopDocument): ShopFeatures {
  return mergeFeatures(DEFAULT_FEATURES, shop.features);
}

/**
 * Merge a partial set of switches over a complete one. Keys the caller left
 * out — including the `undefined` ones a validated DTO instance carries — must
 * keep their current value rather than blanking it.
 */
export function mergeFeatures(
  base: ShopFeatures,
  patch?: Partial<ShopFeatures> | null,
): ShopFeatures {
  const merged = { ...base };
  for (const key of Object.keys(base) as Array<keyof ShopFeatures>) {
    const value = patch?.[key];
    if (typeof value === 'boolean') merged[key] = value;
  }
  return merged;
}

/**
 * Badges the storefront shows. A seller who has never touched them gets a set
 * that matches what their shop actually does — a clothing shop is not told it
 * has "verified used units".
 */
export function resolveTrustBadges(shop: ShopDocument): TrustBadge[] {
  if (shop.trustBadges) {
    return shop.trustBadges.map((b) => ({ icon: b.icon, text: b.text }));
  }

  const features = resolveFeatures(shop);
  const badges: TrustBadge[] = [
    { icon: 'truck', text: 'সারাদেশে delivery' },
  ];
  if (features.usedUnits) {
    badges.unshift({ icon: 'shield', text: 'Verified used units' });
    // Used units without a warranty still have a scannable history.
    badges.push({
      icon: 'qr',
      text: features.warranty ? 'QR warranty' : 'QR verification',
    });
  } else if (features.warranty) {
    badges.push({ icon: 'shield', text: 'Warranty' });
  }
  return badges;
}
