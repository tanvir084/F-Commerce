import {
  buildListingPrompt,
  splitListing,
  LISTING_COMMENT_MARKER,
  StyleProfileInput,
} from './listing';
import { ProductLike } from './chunking';

const product: ProductLike = {
  _id: 'p1',
  shopId: 's1',
  name: 'HP EliteDesk 800 G3 Mini PC',
  category: 'mini-pc',
  condition: 'pre-owned',
  pricePoisha: 1650000,
  stock: 2,
  warrantyMonths: 3,
  warrantyNotes: 'Shop warranty',
  pickupDiscountPoisha: 10000,
  specs: [
    { label: 'CPU', value: 'Intel Core i5-6500T' },
    { label: 'RAM', value: '8GB DDR4' },
  ],
};

const style: StyleProfileInput = {
  voice: 'বন্ধুর মতো, hype নয়',
  forbiddenWords: ['অসাধারণ', 'সেরা'],
  englishTerms: ['RAM', 'SSD'],
  footerTemplate: '📞 01700000000\n📍 GEC Circle, Chattogram',
  hashtagRules: 'সবসময় #TechMohol, সর্বোচ্চ ৩টা',
  usedDisclosure: 'Used জানিয়ে দিবে এবং shop warranty উল্লেখ করবে',
  hookStyles: [{ category: 'mini-pc', style: 'বিদ্যুৎ খরচ কম — এই সুবিধা দিয়ে শুরু' }],
};

describe('buildListingPrompt', () => {
  const { system, user } = buildListingPrompt(product, style);

  it('injects the exact Bengali-numeral price and all facts', () => {
    expect(system).toContain('৳১৬,৫০০');
    expect(system).toContain('Intel Core i5-6500T');
    expect(system).toContain('Warranty: 3 মাস (Shop warranty)');
  });

  it('never mentions warranty or condition when the shop has neither', () => {
    const plain = buildListingPrompt(product, style, {
      features: { warranty: false, condition: false },
    });
    expect(plain.system).not.toContain('Warranty');
    expect(plain.system).not.toContain('Condition:');
    expect(plain.system).not.toContain('Used disclosure');
    expect(plain.system).toContain('৳১৬,৫০০');
  });

  it('carries every style rule', () => {
    expect(system).toContain('অসাধারণ, সেরা');
    expect(system).toContain('RAM, SSD');
    expect(system).toContain('📞 01700000000');
    expect(system).toContain('#TechMohol');
    expect(system).toContain('বন্ধুর মতো, hype নয়');
  });

  it('uses the category hook style and the used disclosure', () => {
    expect(system).toContain('বিদ্যুৎ খরচ কম');
    expect(system).toContain('Used জানিয়ে দিবে');
  });

  it('demands the comment marker and English-only comment block', () => {
    expect(system).toContain(LISTING_COMMENT_MARKER);
    expect(system).toContain('Key Specifications');
  });

  it('asks for a plain generation without feedback', () => {
    expect(user).toBe('Post-টা লেখো।');
  });

  it('regeneration keeps rules and passes previous post + feedback', () => {
    const regen = buildListingPrompt(product, style, {
      feedback: 'shorter hook, no emoji',
      previous: 'পুরনো post…',
    });
    expect(regen.system).toContain('অসাধারণ, সেরা'); // rules unchanged
    expect(regen.user).toContain('shorter hook, no emoji');
    expect(regen.user).toContain('পুরনো post…');
  });

  it('a sale price leads the facts with both prices and the offer instruction', () => {
    const { system } = buildListingPrompt(product, style, {
      salePricePoisha: 1485000,
    });
    expect(system).toContain('৳১৪,৮৫০');
    expect(system).toContain('৳১৬,৫০০');
    expect(system).toContain('ছাড়ের দাম');
  });

  it('new-condition products get no used disclosure', () => {
    const fresh = buildListingPrompt(
      { ...product, condition: 'new' },
      style,
    );
    expect(fresh.system).not.toContain('Used জানিয়ে দিবে');
  });
});

describe('splitListing', () => {
  it('splits post and comment at the marker', () => {
    const { post, comment } = splitListing(
      `দারুণ post\n${LISTING_COMMENT_MARKER}\nCPU: i5-6500T`,
    );
    expect(post).toBe('দারুণ post');
    expect(comment).toBe('CPU: i5-6500T');
  });

  it('returns everything as post when the marker is missing', () => {
    const { post, comment } = splitListing('শুধু post');
    expect(post).toBe('শুধু post');
    expect(comment).toBe('');
  });
});
