import { buildAnswerPrompt, formatTakaBn, selectSources } from './answer';
import { RetrievedChunk } from './types';

const productChunk: RetrievedChunk = {
  entityType: 'product',
  entityId: 'p1',
  text: 'TP-Link Archer C6\nদাম Price: ৳2899 taka (289900 poisha)',
  meta: { name: 'TP-Link Archer C6', pricePoisha: 289900 },
  score: 0.9,
};

const policyChunk: RetrievedChunk = {
  entityType: 'policy',
  entityId: 'pol1',
  text: 'Shop policy দোকানের নিয়ম: Delivery\nঢাকার ভিতরে ৳80',
  meta: { title: 'Delivery' },
  score: 0.8,
};

describe('formatTakaBn', () => {
  it('renders poisha as Bengali numerals with ৳', () => {
    expect(formatTakaBn(289900)).toBe('৳২,৮৯৯');
    expect(formatTakaBn(1650000)).toBe('৳১৬,৫০০');
  });
});

describe('buildAnswerPrompt', () => {
  it('contains the strict grounding rules', () => {
    const { system } = buildAnswerPrompt([productChunk], 'দাম কত?');
    expect(system).toContain('শুধুমাত্র নিচের CONTEXT');
    expect(system).toContain('কোনো দাম উল্লেখ করবে না');
    expect(system).toContain('English-এই রাখবে');
  });

  it('numbers the context and injects the Bengali-numeral price format', () => {
    const { system } = buildAnswerPrompt([productChunk, policyChunk], 'q');
    expect(system).toContain('[1] (product) TP-Link Archer C6');
    expect(system).toContain('[2] (policy) Shop policy');
    expect(system).toContain('দাম (লিখার ফরম্যাট): ৳২,৮৯৯');
  });

  it('appends shop style rules but marks strict rules as overriding', () => {
    const { system } = buildAnswerPrompt([productChunk], 'q', 'আমরা শব্দটি ব্যবহার করবে না');
    expect(system).toContain('আমরা শব্দটি ব্যবহার করবে না');
    expect(system).toContain('কঠোর নিয়মই মানবে');
  });

  it('passes the question through untouched as the user message', () => {
    const { user } = buildAnswerPrompt([productChunk], 'আর্চার সি৬ এর দাম কত?');
    expect(user).toBe('আর্চার সি৬ এর দাম কত?');
  });

  it('handles empty retrieval with an explicit empty-context marker', () => {
    const { system } = buildAnswerPrompt([], 'iphone 15 আছে?');
    expect(system).toContain('(কিছু পাওয়া যায়নি)');
  });

  it('sale prices override the stored price and mention the regular price', () => {
    const { system } = buildAnswerPrompt([productChunk], 'দাম কত?', undefined, {
      p1: 260900,
    });
    expect(system).toContain('৳২,৬০৯');
    expect(system).toContain('ছাড় চলছে');
    expect(system).toContain('৳২,৮৯৯'); // regular price still visible
  });

  it('products without an active sale keep the stored price line', () => {
    const { system } = buildAnswerPrompt([productChunk], 'দাম কত?', undefined, {
      someOtherProduct: 100,
    });
    expect(system).toContain('দাম (লিখার ফরম্যাট): ৳২,৮৯৯');
    expect(system).not.toContain('ছাড় চলছে');
  });
});

describe('selectSources', () => {
  it('keeps only product chunks, capped at 3', () => {
    const many = [
      policyChunk,
      productChunk,
      { ...productChunk, entityId: 'p2' },
      { ...productChunk, entityId: 'p3' },
      { ...productChunk, entityId: 'p4' },
    ];
    const sources = selectSources(many);
    expect(sources).toHaveLength(3);
    expect(sources.every((s) => s.entityType === 'product')).toBe(true);
  });
});
