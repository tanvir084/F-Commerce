export const ENGINE_VERSION = '0.0.1';

// ---------------------------------------------------------------------------
// ingest() — Week 4: turn a shop's catalogue + policies into embedded chunks.
// ---------------------------------------------------------------------------

export interface IngestInput {
  shopId: string;
  /** When set, only re-embed chunks belonging to these entities. */
  onlyEntityIds?: string[];
}

export interface IngestResult {
  shopId: string;
  chunksUpserted: number;
  chunksDeleted: number;
}

export async function ingest(input: IngestInput): Promise<IngestResult> {
  throw new NotImplementedError('ingest', input.shopId);
}

// ---------------------------------------------------------------------------
// answer() — Week 5: grounded streaming Bengali answer for a buyer question.
// ---------------------------------------------------------------------------

export interface AnswerInput {
  shopId: string;
  question: string;
}

export interface AnswerChunk {
  /** Streamed answer token(s). */
  delta: string;
}

export interface AnswerResult {
  text: string;
  /** Product IDs the answer was grounded on; empty when "not available". */
  sourceProductIds: string[];
}

export async function answer(input: AnswerInput): Promise<AnswerResult> {
  throw new NotImplementedError('answer', input.shopId);
}

// ---------------------------------------------------------------------------
// runEvals() — Week 6: score answer() against a dataset of real questions.
// ---------------------------------------------------------------------------

export interface EvalCase {
  question: string;
  expected: {
    priceInPoisha?: number;
    warrantyMonths?: number;
    available?: boolean;
  };
  tags: string[];
}

export interface EvalRunResult {
  shopId: string;
  total: number;
  passed: number;
  failures: Array<{ case: EvalCase; reason: string }>;
}

export async function runEvals(
  shopId: string,
  dataset: EvalCase[],
): Promise<EvalRunResult> {
  throw new NotImplementedError('runEvals', shopId);
}

export class NotImplementedError extends Error {
  constructor(fn: string, shopId: string) {
    super(`engine.${fn}() is not implemented yet (shopId=${shopId})`);
    this.name = 'NotImplementedError';
  }
}
