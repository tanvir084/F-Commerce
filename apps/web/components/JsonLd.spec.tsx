import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { JsonLd, productJsonLd } from './JsonLd';

const shop = {
  name: { bn: 'টেক মহল', en: 'Tech Mohol' },
  slug: 'tech-mohol',
  contactPhone: '01700000000',
  pickupPoint: 'GEC Circle, Chattogram',
};

const product = {
  id: 'p1',
  name: 'TP-Link Archer C6',
  category: 'router',
  condition: 'new' as const,
  pricePoisha: 289900,
  salePricePoisha: null,
  inStock: true,
  warrantyMonths: 12,
  specs: [{ label: 'Ports', value: '4x Gigabit LAN' }],
  images: [],
};

/**
 * The payload is built from seller-written text on a multi-tenant platform,
 * so it IS user input. Inside a <script> tag JSON.stringify alone does not
 * escape "</script>" — without the "<" escape any seller could run script in
 * every buyer's browser on their storefront.
 */
describe('JsonLd script-tag escaping', () => {
  it('cannot be broken out of with </script> in seller text', () => {
    const html = renderToStaticMarkup(
      <JsonLd
        data={{
          name: 'Router </script><script>alert(document.cookie)</script>',
        }}
      />,
    );

    // Exactly one closing tag: the component's own.
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('\\u003c/script>');
  });

  it('escapes every "<", not just the first', () => {
    const html = renderToStaticMarkup(
      <JsonLd data={{ a: '<one>', b: '<two>', c: '<three>' }} />,
    );
    const body = html.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    expect(body).not.toContain('<');
  });

  it('still emits JSON a search engine can parse back unchanged', () => {
    const data = { name: 'Cable <2m> "premium"', price: 100, nested: { ok: true } };
    const html = renderToStaticMarkup(<JsonLd data={data} />);
    const body = html.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');

    // \u003c is a valid JSON escape, so the round-trip is lossless.
    expect(JSON.parse(body)).toEqual(data);
  });
});

describe('productJsonLd', () => {
  it('publishes warranty as a property when the shop offers one', () => {
    const data = productJsonLd(product, shop, 'https://example.com/p1');
    expect(data.additionalProperty).toMatchObject({
      name: 'Warranty',
      value: '12 months',
    });
  });

  it('omits warranty entirely for a shop that does not offer it', () => {
    // A clothing brand: claiming a warranty in structured data would be a
    // promise the shop never made.
    const data = productJsonLd(
      product,
      { ...shop, features: { warranty: false } },
      'https://example.com/p1',
    );
    expect(data.additionalProperty).toBeUndefined();
  });

  it('prices in taka with two decimals, never in poisha', () => {
    const data = productJsonLd(product, shop, 'https://example.com/p1');
    expect(data.offers).toMatchObject({ price: '2899.00', priceCurrency: 'BDT' });
  });
});
