import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addToCart,
  cartCount,
  cartSubtotal,
  clearCart,
  MAX_QTY_PER_LINE,
  readCart,
  removeLine,
  setQty,
  toOrderItems,
} from './cart';

const SHOP = 'tech-mohol';

const line = (over: Partial<Parameters<typeof addToCart>[1]> = {}) => ({
  productId: 'p1',
  qty: 1,
  name: 'Archer C6',
  pricePoisha: 300000,
  ...over,
});

beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('cart', () => {
  it('adds a line and counts it', () => {
    addToCart(SHOP, line());
    expect(readCart(SHOP)).toHaveLength(1);
    expect(cartCount(readCart(SHOP))).toBe(1);
  });

  it('merges the same product+variant instead of duplicating it', () => {
    addToCart(SHOP, line({ qty: 2 }));
    addToCart(SHOP, line({ qty: 3 }));
    const lines = readCart(SHOP);
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(5);
  });

  it('treats two variants of one product as separate lines', () => {
    addToCart(SHOP, line({ productId: 'ram', variantId: 'v4', variantLabel: '4 GB' }));
    addToCart(SHOP, line({ productId: 'ram', variantId: 'v8', variantLabel: '8 GB' }));
    expect(readCart(SHOP)).toHaveLength(2);
  });

  it('refreshes the snapshot price when the same line is re-added', () => {
    addToCart(SHOP, line({ pricePoisha: 300000 }));
    addToCart(SHOP, line({ pricePoisha: 280000 })); // price dropped meanwhile
    expect(readCart(SHOP)[0].pricePoisha).toBe(280000);
  });

  it('caps a line so a typo cannot order a hundred routers', () => {
    addToCart(SHOP, line({ qty: 19 }));
    addToCart(SHOP, line({ qty: 19 }));
    expect(readCart(SHOP)[0].qty).toBe(MAX_QTY_PER_LINE);
    setQty(SHOP, { productId: 'p1' }, 999);
    expect(readCart(SHOP)[0].qty).toBe(MAX_QTY_PER_LINE);
  });

  it('drops a line set to zero rather than keeping an empty row', () => {
    addToCart(SHOP, line());
    setQty(SHOP, { productId: 'p1' }, 0);
    expect(readCart(SHOP)).toEqual([]);
  });

  it('keeps two shops apart', () => {
    addToCart(SHOP, line());
    addToCart('other-shop', line({ productId: 'p2' }));
    expect(readCart(SHOP)).toHaveLength(1);
    expect(readCart('other-shop')[0].productId).toBe('p2');
  });

  it('totals the basket', () => {
    addToCart(SHOP, line({ qty: 2 }));
    addToCart(SHOP, line({ productId: 'p2', pricePoisha: 50000 }));
    expect(cartSubtotal(readCart(SHOP))).toBe(300000 * 2 + 50000);
  });

  it('sends only what the API needs', () => {
    addToCart(SHOP, line({ productId: 'ram', variantId: 'v8', variantLabel: '8 GB', qty: 2 }));
    addToCart(SHOP, line());
    expect(toOrderItems(readCart(SHOP))).toEqual([
      { productId: 'ram', variantId: 'v8', qty: 2 },
      { productId: 'p1', qty: 1 },
    ]);
  });

  it('reads a corrupted or hand-edited basket as empty instead of crashing', () => {
    window.localStorage.setItem(`fc_cart_${SHOP}`, 'not json');
    expect(readCart(SHOP)).toEqual([]);
    window.localStorage.setItem(`fc_cart_${SHOP}`, '{"not":"an array"}');
    expect(readCart(SHOP)).toEqual([]);
    window.localStorage.setItem(`fc_cart_${SHOP}`, '[{"qty":1},{"productId":"ok","qty":2}]');
    expect(readCart(SHOP)).toHaveLength(1);
  });

  it('survives storage being unavailable, as in a private window', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    // Must not throw — the basket simply will not persist.
    expect(() => addToCart(SHOP, line())).not.toThrow();
  });

  it('empties on clear', () => {
    addToCart(SHOP, line());
    clearCart(SHOP);
    expect(readCart(SHOP)).toEqual([]);
  });

  it('removes one line and leaves the rest', () => {
    addToCart(SHOP, line());
    addToCart(SHOP, line({ productId: 'p2' }));
    removeLine(SHOP, { productId: 'p1' });
    expect(readCart(SHOP).map((l) => l.productId)).toEqual(['p2']);
  });
});
