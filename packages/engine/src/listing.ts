import { formatTakaBn } from './answer';
import { ProductLike, ShopFeaturesLike } from './chunking';

/**
 * Per-shop copy rules (BUILD_PLAN Week 7). All fields optional — the
 * generator degrades gracefully to sensible Bengali-first defaults.
 */
export interface StyleProfileInput {
  /** Freeform voice description, e.g. "বন্ধুর মতো, সরাসরি, hype নয়"। */
  voice?: string;
  forbiddenWords?: string[];
  /** Terms that must stay in English (RAM, SSD, router…). */
  englishTerms?: string[];
  /** Rendered verbatim at the end of every post. */
  footerTemplate?: string;
  /** e.g. "সবসময় #TechMohol + category hashtag, সর্বোচ্চ ৫টা"। */
  hashtagRules?: string;
  /** Disclosure rules for pre-owned items. */
  usedDisclosure?: string;
  /** Category-specific hook guidance; empty style = no hook for that category. */
  hookStyles?: Array<{ category: string; style: string }>;
}

export interface ListingOptions {
  /** Regeneration feedback, e.g. "shorter hook" / "no emoji". */
  feedback?: string;
  /** The previous post being revised (required when feedback is set). */
  previous?: string;
  /** Active sale price (integer poisha) — the post leads with the offer. */
  salePricePoisha?: number;
  /** Concepts the shop uses; warranty and condition are omitted when off. */
  features?: ShopFeaturesLike;
}

/** Separates the post from the first-comment block in the streamed output. */
export const LISTING_COMMENT_MARKER = '===COMMENT===';

export interface ListingPrompt {
  system: string;
  user: string;
}

export function buildListingPrompt(
  product: ProductLike,
  style: StyleProfileInput,
  opts: ListingOptions = {},
): ListingPrompt {
  const hook = style.hookStyles?.find(
    (h) => h.category.toLowerCase() === product.category.toLowerCase(),
  );

  const onSale = typeof opts.salePricePoisha === 'number';
  // A shop that does not deal in warranty or used goods must not have those
  // words appear in its posts — not even as "নেই".
  const hasWarranty = opts.features?.warranty !== false;
  const hasCondition = opts.features?.condition !== false;
  const isUsed = hasCondition && product.condition === 'pre-owned';
  const facts = [
    `Name: ${product.name}`,
    `Category: ${product.category}`,
    hasCondition
      ? `Condition: ${product.condition === 'pre-owned' ? 'pre-owned (used)' : 'new'}`
      : null,
    onSale
      ? `দাম (লিখার ফরম্যাট): ${formatTakaBn(opts.salePricePoisha!)} — ছাড়ের দাম (regular দাম ${formatTakaBn(product.pricePoisha)}); post-এ offer-টা highlight করবে এবং দুটো দামই দেখাবে`
      : `দাম (লিখার ফরম্যাট): ${formatTakaBn(product.pricePoisha)}`,
    !hasWarranty
      ? null
      : product.warrantyMonths
        ? `Warranty: ${product.warrantyMonths} মাস${product.warrantyNotes ? ` (${product.warrantyNotes})` : ''}`
        : 'Warranty: নেই',
    product.pickupDiscountPoisha
      ? `Pickup discount: ${formatTakaBn(product.pickupDiscountPoisha)}`
      : null,
    ...((product.variants ?? []).length > 0
      ? [
          'Variants (প্রতিটির নিজস্ব দাম — post-এ সবগুলো দেখাবে):',
          ...(product.variants ?? []).map(
            (v) => `  - ${v.values.filter(Boolean).join(' / ')}: ${formatTakaBn(v.pricePoisha)}`,
          ),
        ]
      : []),
    'Specs:',
    ...(product.specs ?? []).map((s) => `  - ${s.label}: ${s.value}`),
  ].filter(Boolean);

  const system = [
    'তুমি একটি বাংলাদেশী Facebook দোকানের post writer। নিচের PRODUCT FACTS থেকে একটি publish-ready Facebook post লিখবে।',
    '',
    'কঠোর নিয়ম:',
    '১. শুধুমাত্র PRODUCT FACTS-এর তথ্য ব্যবহার করবে — কোনো দাম, spec বা তথ্য বানাবে না; FACTS-এ যা নেই তা post-এ লিখবে না।',
    '২. দাম "দাম (লিখার ফরম্যাট)"-এ যেভাবে দেওয়া আছে হুবহু সেই সংখ্যা লিখবে।',
    `৩. FACTS-এর label বা নির্দেশের নাম (যেমন "দাম (লিখার ফরম্যাট)"${
      isUsed ? ', "Used disclosure"' : ''
    }) post-এ কখনো লিখবে না — শুধু মানগুলো স্বাভাবিক বাক্যে ব্যবহার করবে।`,
    '৪. পোস্ট বাংলায়, কিন্তু technical term English-এ' +
      (style.englishTerms?.length ? ` (অবশ্যই English-এ: ${style.englishTerms.join(', ')})` : '') +
      '।',
    ...(style.forbiddenWords?.length
      ? [`৫. এই শব্দগুলো কখনো ব্যবহার করবে না: ${style.forbiddenWords.join(', ')}`]
      : []),
    ...(style.voice ? [`৬. Voice: ${style.voice}`] : []),
    '',
    'পোস্টের কাঠামো (এই ক্রমে):',
    `- Headline: product নাম + আকর্ষণীয় শিরোনাম`,
    hook?.style
      ? `- Hook: ${hook.style}`
      : hook
        ? '- কোনো hook নয় — সরাসরি specs-এ যাবে'
        : '- ছোট এক লাইনের hook (ঐচ্ছিক)',
    '- ✅ দিয়ে প্রতিটি spec আলাদা লাইনে',
    '- "উপযুক্ত:" লাইন — কার জন্য product-টা ভালো',
    hasWarranty ? '- দাম ও warranty/box লাইন' : '- দামের লাইন',
    ...(isUsed && style.usedDisclosure
      ? [`- Used disclosure (অবশ্যই): ${style.usedDisclosure}`]
      : isUsed
        ? ['- Used item — condition পরিষ্কারভাবে উল্লেখ করবে']
        : []),
    ...(style.footerTemplate
      ? ['- Footer (হুবহু এই লেখা, পরিবর্তন ছাড়া):', style.footerTemplate]
      : []),
    ...(style.hashtagRules ? [`- Hashtag নিয়ম: ${style.hashtagRules}`] : []),
    '',
    `পোস্ট শেষ করে ঠিক এই marker লিখবে: ${LISTING_COMMENT_MARKER}`,
    'তারপর first-comment লিখবে: প্রথম লাইন "Key Specifications", তারপর প্রতিটি spec এক লাইনে এই ফরম্যাটে (উদাহরণ):',
    'CPU: Intel Core i5-6500T',
    'RAM: 8GB DDR4',
    hasWarranty
      ? 'পুরো comment plain English-এ — কোনো emoji, বাংলা, "Label"/"Value" শব্দ বা বিক্রির ভাষা নয়। Price ও warranty-ও এভাবে এক লাইনে দিবে।'
      : 'পুরো comment plain English-এ — কোনো emoji, বাংলা, "Label"/"Value" শব্দ বা বিক্রির ভাষা নয়। Price-ও এভাবে এক লাইনে দিবে।',
    '',
    'PRODUCT FACTS:',
    ...facts,
  ]
    .filter(Boolean)
    .join('\n');

  const user = opts.feedback
    ? [
        'আগের post-টা নিচে আছে। Feedback অনুযায়ী নতুন version লেখো — বাকি সব নিয়ম ও কাঠামো অপরিবর্তিত রাখবে।',
        `Feedback: ${opts.feedback}`,
        '',
        'আগের post:',
        opts.previous ?? '',
      ].join('\n')
    : 'Post-টা লেখো।';

  return { system, user };
}

/** Split streamed output into { post, comment } once complete. */
export function splitListing(fullText: string): { post: string; comment: string } {
  const index = fullText.indexOf(LISTING_COMMENT_MARKER);
  if (index === -1) return { post: fullText.trim(), comment: '' };
  return {
    post: fullText.slice(0, index).trim(),
    comment: fullText.slice(index + LISTING_COMMENT_MARKER.length).trim(),
  };
}
