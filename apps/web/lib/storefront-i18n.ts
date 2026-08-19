/**
 * Buyer-facing storefront strings in both languages. Which one renders is a
 * BRAND choice (theme.lang, set in the Storefront design editor) — unlike the
 * dashboard's per-user toggle. Technical terms stay English in both.
 */
import { formatTaka, toBengaliDigits } from './format';
import type { ThemeLang } from './theme';

export function nIn(lang: ThemeLang, value: number | string): string {
  return lang === 'bn' ? toBengaliDigits(value) : String(value);
}

export function takaIn(lang: ThemeLang, pricePoisha: number): string {
  if (lang === 'bn') return formatTaka(pricePoisha);
  return `৳${(pricePoisha / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export interface StorefrontStrings {
  allProducts: string;
  deliveryInfo: string;
  nationwide: string;
  verifiedUnits: string;
  qrWarranty: string;
  newBadge: string;
  usedBadge: string;
  stockOutBadge: string;
  restocking: string;
  warrantyMonths: (n: string) => string;
  noWarranty: string;
  noProducts: string;
  itemsCount: (n: string) => string;
  courierLine: (inside: string, outside: string) => [string, string, string];
  pickupPoint: string;
  sortNewest: string;
  sortPriceAsc: string;
  sortPriceDesc: string;
  priceList: string;
  call: string;
  usedTag: string;
  stockOutTag: string;
  priceNote: string;
}

const BN: StorefrontStrings = {
  allProducts: 'সব Product',
  deliveryInfo: 'ডেলিভারি তথ্য',
  nationwide: 'সারাদেশে delivery',
  verifiedUnits: 'Verified used units',
  qrWarranty: 'QR warranty',
  newBadge: 'নতুন',
  usedBadge: 'USED',
  stockOutBadge: 'STOCK OUT',
  restocking: 'আবার আসছে',
  warrantyMonths: (n) => `Warranty ${n} মাস`,
  noWarranty: 'Warranty নেই',
  noProducts: 'কোনো product এখনো যোগ করা হয়নি।',
  itemsCount: (n) => `${n}টি item`,
  courierLine: (inside, outside) => ['ঢাকার ভিতরে ', ` · ঢাকার বাইরে `, ''],
  pickupPoint: 'Pickup point',
  sortNewest: 'নতুন আগে',
  sortPriceAsc: 'দাম: কম → বেশি',
  sortPriceDesc: 'দাম: বেশি → কম',
  priceList: 'Price list',
  call: 'Call/WhatsApp:',
  usedTag: '(used)',
  stockOutTag: '(stock out)',
  priceNote: 'দাম পরিবর্তনশীল — order এর আগে confirm করে নিন',
};

const EN: StorefrontStrings = {
  allProducts: 'All Products',
  deliveryInfo: 'Delivery info',
  nationwide: 'Nationwide delivery',
  verifiedUnits: 'Verified used units',
  qrWarranty: 'QR warranty',
  newBadge: 'NEW',
  usedBadge: 'USED',
  stockOutBadge: 'STOCK OUT',
  restocking: 'Restocking soon',
  warrantyMonths: (n) => `Warranty ${n} mo`,
  noWarranty: 'No warranty',
  noProducts: 'No products added yet.',
  itemsCount: (n) => `${n} items`,
  courierLine: () => ['Inside Dhaka ', ` · outside Dhaka `, ''],
  pickupPoint: 'Pickup point',
  sortNewest: 'Newest first',
  sortPriceAsc: 'Price: low → high',
  sortPriceDesc: 'Price: high → low',
  priceList: 'Price list',
  call: 'Call/WhatsApp:',
  usedTag: '(used)',
  stockOutTag: '(stock out)',
  priceNote: 'Prices may change — please confirm before ordering',
};

export function storefrontStrings(lang: ThemeLang): StorefrontStrings {
  return lang === 'en' ? EN : BN;
}
