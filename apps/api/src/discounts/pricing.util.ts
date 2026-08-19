import { DiscountCampaign } from '../schemas';

export interface Discountable {
  _id: unknown;
  category: string;
  pricePoisha: number;
}

export interface SaleInfo {
  salePricePoisha: number;
  /** Rounded % for the badge, e.g. 10 → "-১০%". */
  discountPercent: number;
  campaignName: string;
}

function applies(campaign: DiscountCampaign, product: Discountable): boolean {
  const byProduct = campaign.productIds.some(
    (id) => id.toString() === String(product._id),
  );
  const byCategory = campaign.categories.includes(product.category);
  // Both scopes empty = storewide.
  if (campaign.productIds.length === 0 && campaign.categories.length === 0) {
    return true;
  }
  return byProduct || byCategory;
}

function saleFor(campaign: DiscountCampaign, pricePoisha: number): number {
  if (campaign.type === 'percent') {
    return Math.round((pricePoisha * (100 - campaign.value)) / 100);
  }
  return Math.max(0, pricePoisha - campaign.value);
}

/** Best (lowest-price) applicable campaign, or null when none applies. */
export function computeSale(
  product: Discountable,
  campaigns: DiscountCampaign[],
): SaleInfo | null {
  let best: SaleInfo | null = null;
  for (const campaign of campaigns) {
    if (!applies(campaign, product)) continue;
    const salePricePoisha = saleFor(campaign, product.pricePoisha);
    if (salePricePoisha >= product.pricePoisha) continue;
    if (!best || salePricePoisha < best.salePricePoisha) {
      best = {
        salePricePoisha,
        discountPercent: Math.round(
          ((product.pricePoisha - salePricePoisha) / product.pricePoisha) * 100,
        ),
        campaignName: campaign.name,
      };
    }
  }
  return best;
}
