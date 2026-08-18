import {
  containsAny,
  priceVariants,
  runEvals,
  scoreCase,
  toBengaliDigits,
  warrantyVariants,
  ANY_PRICE_RE,
  UNAVAILABLE_RE,
  EvalCase,
} from './evals';
import { AnswerStream } from './types';

describe('matchers', () => {
  it('converts to Bengali digits', () => {
    expect(toBengaliDigits('2899')).toBe('২৮৯৯');
  });

  it('accepts every price rendering', () => {
    const variants = priceVariants(289900);
    expect(variants).toEqual(
      expect.arrayContaining(['2899', '2,899', '২৮৯৯', '২,৮৯৯']),
    );
    expect(containsAny('দাম ৳২,৮৯৯ টাকা', variants)).toBe(true);
    expect(containsAny('price is 2899 taka', variants)).toBe(true);
    expect(containsAny('দাম ৳৩,০০০', variants)).toBe(false);
  });

  it('accepts month and year warranty renderings', () => {
    const variants = warrantyVariants(36);
    expect(containsAny('warranty ৩ বছর', variants)).toBe(true);
    expect(containsAny('36 months warranty', variants)).toBe(true);
    const twelve = warrantyVariants(12);
    expect(containsAny('১ বছর warranty', twelve)).toBe(true);
  });

  it('detects unavailable phrasing and any-price leakage', () => {
    expect(UNAVAILABLE_RE.test('দুঃখিত, এটা এই মুহূর্তে নেই')).toBe(true);
    expect(UNAVAILABLE_RE.test('জি ভাই, stock এ আছে')).toBe(false);
    expect(ANY_PRICE_RE.test('দাম ৳২,৮৯৯')).toBe(true);
    expect(ANY_PRICE_RE.test('দাম বলা যাচ্ছে না')).toBe(false);
  });
});

describe('scoreCase', () => {
  const priceCase: EvalCase = {
    id: 'c1',
    question: 'আর্চার সি৬ এর দাম কত?',
    tags: ['price'],
    expect: { productName: 'Archer C6', pricePoisha: 289900, available: true },
  };

  it('passes when price, availability and citation line up', () => {
    const result = scoreCase(
      priceCase,
      'Archer C6 এর দাম ৳২,৮৯৯।',
      'TP-Link Archer C6 AC1200 Router',
      100,
    );
    expect(result.checks).toEqual({
      price: 'pass',
      warranty: 'skip',
      availability: 'pass',
      groundedness: 'pass',
      facts: 'skip',
    });
    expect(result.passed).toBe(true);
  });

  it('fails on a wrong price even when everything else passes', () => {
    const result = scoreCase(priceCase, 'দাম ৳৩,১০০', 'TP-Link Archer C6', 100);
    expect(result.checks.price).toBe('fail');
    expect(result.passed).toBe(false);
  });

  it('fails groundedness when the wrong product is cited', () => {
    const result = scoreCase(priceCase, 'দাম ৳২,৮৯৯', 'TL-WR841N', 100);
    expect(result.checks.groundedness).toBe('fail');
  });

  it('unavailable case fails if ANY price appears', () => {
    const notStocked: EvalCase = {
      id: 'c2',
      question: 'iPhone দাম?',
      tags: ['availability'],
      expect: { available: false },
    };
    expect(
      scoreCase(notStocked, 'দুঃখিত, iPhone আমাদের নেই।', null, 10).passed,
    ).toBe(true);
    expect(
      scoreCase(notStocked, 'iPhone নেই, তবে router ৳২,৮৯৯', null, 10).passed,
    ).toBe(false);
  });
});

describe('runEvals', () => {
  const cases: EvalCase[] = [
    {
      id: 'ok',
      question: 'দাম?',
      tags: [],
      expect: { pricePoisha: 289900, productName: 'Archer' },
    },
    { id: 'nope', question: 'iPhone?', tags: [], expect: { available: false } },
  ];

  const fakeAnswerer = {
    async answer({ question }: { question: string }): Promise<AnswerStream> {
      const text = question === 'দাম?' ? 'দাম ৳২,৮৯৯' : 'দুঃখিত, এটা নেই';
      return {
        stream: (async function* () {
          yield text;
        })(),
        sources:
          question === 'দাম?'
            ? [
                {
                  entityType: 'product' as const,
                  entityId: 'p1',
                  text: '',
                  meta: { name: 'Archer C6' },
                  score: 0.9,
                },
              ]
            : [],
      };
    },
  };

  it('runs all cases, scores them, and reports progress', async () => {
    const progress: number[] = [];
    const summary = await runEvals(fakeAnswerer, cases, {
      shopId: 'shop1',
      onCaseDone: (done) => progress.push(done),
    });
    expect(summary.total).toBe(2);
    expect(summary.passed).toBe(2);
    expect(summary.passRate).toBe(1);
    expect(progress).toEqual([1, 2]);
  });

  it('honors the limit option', async () => {
    const summary = await runEvals(fakeAnswerer, cases, {
      shopId: 'shop1',
      limit: 1,
    });
    expect(summary.total).toBe(1);
  });
});
