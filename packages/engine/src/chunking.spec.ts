import { buildProductChunk, buildPolicyChunk } from './chunking';

const baseProduct = {
  _id: 'p1',
  shopId: 's1',
  name: 'TP-Link Archer C6 AC1200',
  category: 'router',
  condition: 'new' as const,
  pricePoisha: 289900,
  stock: 5,
  warrantyMonths: 12,
  warrantyNotes: 'Official warranty',
  pickupDiscountPoisha: 10000,
  specs: [{ label: 'Ports', value: '4x Gigabit LAN' }],
};

describe('buildProductChunk', () => {
  it('contains name, price in taka, warranty and specs', () => {
    const chunk = buildProductChunk(baseProduct);
    expect(chunk.text).toContain('TP-Link Archer C6 AC1200');
    expect(chunk.text).toContain('৳2899');
    expect(chunk.text).toContain('12 months');
    expect(chunk.text).toContain('Ports: 4x Gigabit LAN');
    expect(chunk.text).toContain('Pickup discount');
  });

  it('leaves warranty and condition out for a shop that does not use them', () => {
    // A clothing brand: indexing "no warranty" would invite the assistant to
    // discuss a concept the shop has nothing to say about.
    const chunk = buildProductChunk(
      { ...baseProduct, warrantyMonths: 0, warrantyNotes: undefined },
      { warranty: false, condition: false },
    );
    expect(chunk.text).not.toContain('Warranty');
    expect(chunk.text).not.toContain('ওয়ারেন্টি');
    expect(chunk.text).not.toContain('Condition');
    expect(chunk.text).toContain('দাম');
  });

  it('mixes Bengali and English keywords for the category and condition', () => {
    const chunk = buildProductChunk(baseProduct);
    expect(chunk.text).toContain('রাউটার'); // category keyword
    expect(chunk.text).toContain('নতুন'); // condition keyword
    expect(chunk.text).toContain('দাম'); // price keyword
  });

  it('marks used products and stock-out in both languages', () => {
    const chunk = buildProductChunk({
      ...baseProduct,
      condition: 'pre-owned',
      stock: 0,
    });
    expect(chunk.text).toContain('ব্যবহৃত');
    expect(chunk.text).toContain('pre-owned');
    expect(chunk.text).toContain('stock out');
    expect(chunk.text).toContain('নেই');
  });

  it('carries meta used later for grounding checks', () => {
    const chunk = buildProductChunk(baseProduct);
    expect(chunk.meta).toMatchObject({
      name: baseProduct.name,
      pricePoisha: 289900,
      warrantyMonths: 12,
    });
    expect(chunk.entityType).toBe('product');
    expect(chunk.entityId).toBe('p1');
    expect(chunk.shopId).toBe('s1');
  });
});

describe('buildPolicyChunk', () => {
  it('keeps title and body with a bilingual policy marker', () => {
    const chunk = buildPolicyChunk({
      _id: 'pol1',
      shopId: 's1',
      title: 'Delivery',
      body: 'ঢাকার ভিতরে ১-২ দিন, বাইরে ২-৪ দিন। Courier: Steadfast.',
    });
    expect(chunk.text).toContain('দোকানের নিয়ম');
    expect(chunk.text).toContain('Delivery');
    expect(chunk.text).toContain('Steadfast');
    expect(chunk.entityType).toBe('policy');
  });
});
