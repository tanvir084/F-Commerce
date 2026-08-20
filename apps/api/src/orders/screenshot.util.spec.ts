import {
  isValidBdPhone,
  matchProduct,
  normalizeBdPhone,
  parseModelJson,
} from './screenshot.util';

describe('screenshot-to-order helpers', () => {
  describe('normalizeBdPhone', () => {
    it.each([
      ['+880 1711-123456', '01711123456'],
      ['8801711123456', '01711123456'],
      ['১৭১১১২৩৪৫৬', '01711123456'], // Bengali digits, missing leading 0
      ['০১৭১১১২৩৪৫৬', '01711123456'],
      ['01711 123 456', '01711123456'],
    ])('%s → %s', (input, expected) => {
      const out = normalizeBdPhone(input);
      expect(out).toBe(expected);
      expect(isValidBdPhone(out)).toBe(true);
    });

    it('leaves garbage invalid instead of inventing a number', () => {
      expect(isValidBdPhone(normalizeBdPhone('call me'))).toBe(false);
      expect(isValidBdPhone(normalizeBdPhone('12345'))).toBe(false);
    });
  });

  describe('parseModelJson', () => {
    it('parses strict JSON', () => {
      const out = parseModelJson(
        '{"buyerName":"Rahim","buyerPhone":"01711123456","address":null,' +
          '"channel":"courier","items":[{"name":"Archer C6","qty":2}]}',
      );
      expect(out).toEqual({
        buyerName: 'Rahim',
        buyerPhone: '01711123456',
        address: null,
        channel: 'courier',
        items: [{ name: 'Archer C6', qty: 2 }],
      });
    });

    it('tolerates markdown fences and prose', () => {
      const out = parseModelJson(
        'Here is the order:\n```json\n{"buyerName":null,"buyerPhone":null,' +
          '"address":"Mirpur 10, Dhaka","channel":null,"items":[]}\n```\nDone.',
      );
      expect(out?.address).toBe('Mirpur 10, Dhaka');
      expect(out?.channel).toBeNull();
    });

    it('clamps qty into 1..20 and drops nameless items', () => {
      const out = parseModelJson(
        '{"items":[{"name":"SSD","qty":999},{"name":"  "},{"name":"RAM"}]}',
      );
      expect(out?.items).toEqual([
        { name: 'SSD', qty: 20 },
        { name: 'RAM', qty: 1 },
      ]);
    });

    it('returns null for non-JSON', () => {
      expect(parseModelJson('cannot read this image')).toBeNull();
    });
  });

  describe('matchProduct', () => {
    const products = [
      { id: '1', name: 'TP-Link Archer C6 Router' },
      { id: '2', name: 'Samsung 980 500GB NVMe SSD' },
      { id: '3', name: 'i5-6500 + H110M + 8GB DDR4 Combo' },
    ];

    it('matches loose buyer wording to the right product', () => {
      expect(matchProduct('archer c6 router er dam koto', products)?.id).toBe('1');
      expect(matchProduct('Samsung 980 NVMe 500gb ssd nibo', products)?.id).toBe('2');
    });

    it('leaves unknown items unmatched instead of guessing', () => {
      expect(matchProduct('iPhone 13 Pro', products)).toBeNull();
      expect(matchProduct('router', products)).toBeNull(); // too weak a signal
    });
  });
});
