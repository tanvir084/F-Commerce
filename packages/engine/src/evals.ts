import { AnswerInput, AnswerStream } from './types';

// ---------------------------------------------------------------------------
// Dataset format (BUILD_PLAN Week 6)
// ---------------------------------------------------------------------------

export interface EvalCase {
  id: string;
  question: string;
  tags: string[];
  expect: {
    /** Groundedness: the top cited source must be this product (substring). */
    productName?: string;
    /** Exact stored price must appear (Bengali or western numerals). */
    pricePoisha?: number;
    /** Warranty length must appear (months, or years when divisible). */
    warrantyMonths?: number;
    /** false → answer must say "not available" and contain NO ৳ amount. */
    available?: boolean;
    /** Free-fact check: at least one variant must appear (case-insensitive). */
    mustContainAny?: string[];
  };
}

export type CheckOutcome = 'pass' | 'fail' | 'skip';

export interface EvalCaseResult {
  id: string;
  question: string;
  tags: string[];
  checks: {
    price: CheckOutcome;
    warranty: CheckOutcome;
    availability: CheckOutcome;
    groundedness: CheckOutcome;
    facts: CheckOutcome;
  };
  passed: boolean;
  answer: string;
  citedProduct: string | null;
  expected: EvalCase['expect'];
  durationMs: number;
}

export interface EvalRunSummary {
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  cases: EvalCaseResult[];
}

// ---------------------------------------------------------------------------
// Matchers — deterministic, unit-tested, no LLM judging
// ---------------------------------------------------------------------------

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** All accepted renderings of a price: ৳2,899 / 2899 / ২,৮৯৯ / ২৮৯৯. */
export function priceVariants(pricePoisha: number): string[] {
  const taka = pricePoisha / 100;
  const plain = String(taka);
  const grouped = taka.toLocaleString('en-IN');
  return [...new Set([
    plain,
    grouped,
    toBengaliDigits(plain),
    toBengaliDigits(grouped),
  ])];
}

/** Accepted renderings of a warranty length: 12 / ১২ / "1 year" / "১ বছর". */
export function warrantyVariants(months: number): string[] {
  const variants = [String(months), toBengaliDigits(String(months))];
  if (months % 12 === 0) {
    const years = months / 12;
    variants.push(
      `${years} বছর`,
      `${toBengaliDigits(String(years))} বছর`,
      `${years} year`,
    );
  }
  return variants;
}

export function containsAny(text: string, variants: string[]): boolean {
  const lower = text.toLowerCase();
  return variants.some((v) => lower.includes(v.toLowerCase()));
}

/** Bengali/banglish ways of saying "we don't have it". */
export const UNAVAILABLE_RE =
  /নেই|নাই|দুঃখিত|শেষ হয়ে|থাকছে না|out of stock|stock ?(?:e|এ)? ?(?:nei|nai)|available (?:না|নয়|noy|nei)/i;

/** Any taka amount at all — must be absent from "not available" answers. */
export const ANY_PRICE_RE = /৳\s?[০-৯0-9]/;

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export function scoreCase(
  evalCase: EvalCase,
  answer: string,
  citedProduct: string | null,
  durationMs: number,
): EvalCaseResult {
  const { expect } = evalCase;

  const price: CheckOutcome =
    expect.pricePoisha === undefined
      ? 'skip'
      : containsAny(answer, priceVariants(expect.pricePoisha))
        ? 'pass'
        : 'fail';

  const warranty: CheckOutcome =
    expect.warrantyMonths === undefined
      ? 'skip'
      : containsAny(answer, warrantyVariants(expect.warrantyMonths))
        ? 'pass'
        : 'fail';

  let availability: CheckOutcome = 'skip';
  if (expect.available === false) {
    availability =
      UNAVAILABLE_RE.test(answer) && !ANY_PRICE_RE.test(answer)
        ? 'pass'
        : 'fail';
  } else if (expect.available === true) {
    availability = UNAVAILABLE_RE.test(answer) ? 'fail' : 'pass';
  }

  const groundedness: CheckOutcome =
    expect.productName === undefined
      ? 'skip'
      : citedProduct !== null &&
          citedProduct.toLowerCase().includes(expect.productName.toLowerCase())
        ? 'pass'
        : 'fail';

  const facts: CheckOutcome =
    expect.mustContainAny === undefined
      ? 'skip'
      : containsAny(answer, expect.mustContainAny)
        ? 'pass'
        : 'fail';

  const checks = { price, warranty, availability, groundedness, facts };
  return {
    id: evalCase.id,
    question: evalCase.question,
    tags: evalCase.tags,
    checks,
    passed: Object.values(checks).every((c) => c !== 'fail'),
    answer,
    citedProduct,
    expected: expect,
    durationMs,
  };
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export interface Answerer {
  answer(input: AnswerInput): Promise<AnswerStream>;
}

export interface RunEvalsOptions {
  shopId: string;
  styleRules?: string;
  /** Run only the first N cases (local CPU LLM runs are slow). */
  limit?: number;
  onCaseDone?: (done: number, total: number, result: EvalCaseResult) => void;
}

/** Sequential on purpose: a CPU-bound local LLM serves one answer at a time. */
export async function runEvals(
  answerer: Answerer,
  cases: EvalCase[],
  opts: RunEvalsOptions,
): Promise<EvalRunSummary> {
  const selected = opts.limit ? cases.slice(0, opts.limit) : cases;
  const results: EvalCaseResult[] = [];

  for (const evalCase of selected) {
    const started = Date.now();
    let answer = '';
    let cited: string | null = null;
    try {
      const { stream, sources } = await answerer.answer({
        shopId: opts.shopId,
        question: evalCase.question,
        styleRules: opts.styleRules,
      });
      for await (const delta of stream) answer += delta;
      cited = (sources[0]?.meta.name as string | undefined) ?? null;
    } catch (err) {
      answer = `__ERROR__: ${(err as Error).message}`;
    }

    const result = scoreCase(evalCase, answer, cited, Date.now() - started);
    results.push(result);
    opts.onCaseDone?.(results.length, selected.length, result);
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    passRate: results.length ? passed / results.length : 0,
    cases: results,
  };
}
