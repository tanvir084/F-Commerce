import { describe, expect, it } from 'vitest';
import { foldForSearch, matchesQuery, searchProducts } from './product-search';

const router = {
  name: 'TP-Link Archer C6 AC1200',
  category: 'router',
  specs: [
    { label: 'Ports', value: '4x Gigabit LAN' },
    { label: 'Speed', value: 'AC1200' },
  ],
};
const ram = {
  name: 'DDR4 Laptop RAM',
  category: 'ram',
  options: [{ name: 'RAM', values: ['4 GB', '8 GB'] }],
};
const bengali = { name: 'রাউটার স্ট্যান্ড', category: 'accessory' };

describe('foldForSearch', () => {
  it('folds case, Bengali digits and spacing so "8 GB" and "৮gb" agree', () => {
    expect(foldForSearch('8 GB')).toBe('8gb');
    expect(foldForSearch('৮ GB')).toBe('8gb');
    expect(foldForSearch('TP-Link')).toBe('tplink');
    expect(foldForSearch('4x Gigabit LAN')).toBe('4xgigabitlan');
  });
});

describe('matchesQuery', () => {
  it('matches part of a name, in any case', () => {
    expect(matchesQuery(router, 'archer')).toBe(true);
    expect(matchesQuery(router, 'ARCHER')).toBe(true);
    expect(matchesQuery(router, 'c6')).toBe(true);
  });

  it('matches the category, so a buyer can type what a thing is', () => {
    expect(matchesQuery(router, 'router')).toBe(true);
  });

  it('matches spec values — how buyers actually shop for parts', () => {
    expect(matchesQuery(router, 'gigabit')).toBe(true);
    expect(matchesQuery(router, 'ac1200')).toBe(true);
  });

  it('matches a variant value', () => {
    expect(matchesQuery(ram, '8gb')).toBe(true);
    expect(matchesQuery(ram, '8 GB')).toBe(true);
    // Typed on a Bangla keyboard.
    expect(matchesQuery(ram, '৮ GB')).toBe(true);
  });

  it('searches Bengali product names', () => {
    expect(matchesQuery(bengali, 'রাউটার')).toBe(true);
    expect(matchesQuery(bengali, 'স্ট্যান্ড')).toBe(true);
  });

  it('narrows with every term rather than widening', () => {
    expect(matchesQuery(router, 'archer router')).toBe(true);
    // "archer" hits, "ssd" does not — so the product does not match.
    expect(matchesQuery(router, 'archer ssd')).toBe(false);
  });

  it('survives punctuation and stray spacing a buyer types', () => {
    expect(matchesQuery(router, 'tp-link')).toBe(true);
    expect(matchesQuery(router, 'tp link')).toBe(true);
    expect(matchesQuery(router, '  archer  ')).toBe(true);
  });

  it('returns nothing rather than everything for a genuine miss', () => {
    expect(matchesQuery(router, 'refrigerator')).toBe(false);
  });
});

describe('searchProducts', () => {
  const all = [router, ram, bengali];

  it('shows the whole catalogue for a blank query', () => {
    expect(searchProducts(all, '')).toHaveLength(3);
    expect(searchProducts(all, '   ')).toHaveLength(3);
  });

  it('filters to the matches', () => {
    expect(searchProducts(all, 'ram').map((p) => p.name)).toEqual(['DDR4 Laptop RAM']);
  });

  it('returns an empty list when nothing matches', () => {
    expect(searchProducts(all, 'laptop charger')).toEqual([]);
  });
});
