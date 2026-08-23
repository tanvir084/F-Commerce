/**
 * Deep links into the apps where Facebook-commerce actually happens. Most
 * buyers never fill a form — they message — so every surface that shows a
 * product should be one tap from a chat with the text already written.
 */

/** wa.me wants a country-coded number with no punctuation: 8801XXXXXXXXX. */
export function whatsappNumber(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (/^01\d{9}$/.test(digits)) return `88${digits}`;
  if (/^8801\d{9}$/.test(digits)) return digits;
  return null;
}

export function whatsappLink(phone: string, message: string): string | null {
  const number = whatsappNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/** Accepts a username, an m.me link, or a full facebook.com page URL. */
export function messengerLink(handle: string): string | null {
  const value = handle.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const username = value.replace(/^@/, '').replace(/\/+$/, '');
  return /^[\w.]+$/.test(username) ? `https://m.me/${username}` : null;
}

/** "Archer C6 — ৳2,899 — এটা কি আছে?" */
export function productEnquiry(
  productName: string,
  price: string,
  url: string,
): string {
  return `${productName} — ${price}\n${url}\n\nএটা কি stock-এ আছে?`;
}

/**
 * The Bengali order summary a seller currently retypes by hand for every
 * order. Lines are omitted rather than left blank when they do not apply.
 */
export function orderSummary(order: {
  shopName: string;
  buyerName: string;
  items: Array<{ name: string; variantLabel?: string; qty: number }>;
  codDueTaka: string;
  channel: 'courier' | 'pickup';
  trackingUrl?: string | null;
  courier?: { provider: string; trackingCode: string } | null;
}): string {
  const lines = [
    `${order.shopName} — আপনার order`,
    '',
    `${order.buyerName},`,
    ...order.items.map(
      (i) => `• ${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''} ×${i.qty}`,
    ),
    '',
    order.channel === 'pickup'
      ? `মোট: ${order.codDueTaka} (pickup)`
      : `Cash on delivery: ${order.codDueTaka}`,
  ];
  if (order.courier) {
    lines.push(`Courier: ${order.courier.provider} — ${order.courier.trackingCode}`);
  }
  if (order.trackingUrl) {
    lines.push('', `Order কোথায় আছে দেখুন: ${order.trackingUrl}`);
  }
  lines.push('', 'ধন্যবাদ!');
  return lines.join('\n');
}
