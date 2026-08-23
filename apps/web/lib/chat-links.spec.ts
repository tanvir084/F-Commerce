import { describe, expect, it } from 'vitest';
import {
  messengerLink,
  orderSummary,
  productEnquiry,
  whatsappLink,
  whatsappNumber,
} from './chat-links';

describe('whatsappNumber', () => {
  it('adds the country code to a local BD number', () => {
    expect(whatsappNumber('01711111111')).toBe('8801711111111');
    expect(whatsappNumber('017-1111 1111')).toBe('8801711111111');
  });

  it('accepts an already-prefixed number', () => {
    expect(whatsappNumber('8801711111111')).toBe('8801711111111');
    expect(whatsappNumber('+880 1711 111111')).toBe('8801711111111');
  });

  it('refuses anything that is not a BD mobile', () => {
    // A bad link is worse than no button: it opens WhatsApp on a dead number.
    expect(whatsappNumber('12345')).toBeNull();
    expect(whatsappNumber('0171111111')).toBeNull(); // one digit short
    expect(whatsappNumber('')).toBeNull();
  });
});

describe('whatsappLink', () => {
  it('encodes the message so newlines and ৳ survive', () => {
    const link = whatsappLink('01711111111', 'Archer C6 — ৳2,899\nআছে?');
    expect(link).toContain('https://wa.me/8801711111111?text=');
    expect(link).toContain('%0A'); // the newline
    expect(decodeURIComponent(link!.split('text=')[1])).toContain('৳2,899');
  });

  it('returns null rather than a broken link', () => {
    expect(whatsappLink('nope', 'hi')).toBeNull();
  });
});

describe('messengerLink', () => {
  it('accepts a username, a full link, or an @handle', () => {
    expect(messengerLink('techmohol')).toBe('https://m.me/techmohol');
    expect(messengerLink('@techmohol')).toBe('https://m.me/techmohol');
    expect(messengerLink('https://facebook.com/techmohol')).toBe('https://facebook.com/techmohol');
    expect(messengerLink('tech.mohol/')).toBe('https://m.me/tech.mohol');
  });

  it('refuses a handle that would build a nonsense URL', () => {
    expect(messengerLink('')).toBeNull();
    expect(messengerLink('  ')).toBeNull();
    expect(messengerLink('has spaces')).toBeNull();
  });
});

describe('productEnquiry', () => {
  it('leads with the product and price, then the link', () => {
    const text = productEnquiry('Archer C6', '৳2,899', 'https://x/p/1');
    expect(text).toContain('Archer C6 — ৳2,899');
    expect(text).toContain('https://x/p/1');
    expect(text).toContain('stock-এ আছে');
  });
});

describe('orderSummary', () => {
  const base = {
    shopName: 'টেক মহল',
    buyerName: 'Rahim',
    items: [{ name: 'Archer C6', qty: 2 }],
    codDueTaka: '৳5,798',
    channel: 'courier' as const,
  };

  it('writes the message a seller would otherwise retype', () => {
    const text = orderSummary({ ...base, trackingUrl: 'https://x/t/abc' });
    expect(text).toContain('টেক মহল');
    expect(text).toContain('• Archer C6 ×2');
    expect(text).toContain('Cash on delivery: ৳5,798');
    expect(text).toContain('https://x/t/abc');
  });

  it('names the variant when there is one', () => {
    const text = orderSummary({
      ...base,
      items: [{ name: 'DDR4 RAM', variantLabel: '8 GB', qty: 1 }],
    });
    expect(text).toContain('• DDR4 RAM (8 GB) ×1');
  });

  it('says "মোট" for a pickup order, not cash on delivery', () => {
    const text = orderSummary({ ...base, channel: 'pickup' });
    expect(text).toContain('মোট: ৳5,798 (pickup)');
    expect(text).not.toContain('Cash on delivery');
  });

  it('omits the courier and tracking lines when there are none', () => {
    const text = orderSummary(base);
    expect(text).not.toContain('Courier:');
    expect(text).not.toContain('Order কোথায়');
    expect(text.trimEnd().endsWith('ধন্যবাদ!')).toBe(true);
  });
});
