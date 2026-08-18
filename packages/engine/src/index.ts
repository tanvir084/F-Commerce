export const ENGINE_VERSION = '0.3.0';

export * from './types';
export { createEngine, Engine } from './engine';
export { buildProductChunk, buildPolicyChunk } from './chunking';
export type { ProductLike, PolicyLike } from './chunking';
export { buildAnswerPrompt, selectSources, formatTakaBn } from './answer';
export {
  buildListingPrompt,
  splitListing,
  LISTING_COMMENT_MARKER,
} from './listing';
export type { StyleProfileInput, ListingOptions } from './listing';
export {
  runEvals,
  scoreCase,
  priceVariants,
  warrantyVariants,
  toBengaliDigits,
  containsAny,
  UNAVAILABLE_RE,
  ANY_PRICE_RE,
} from './evals';
export type {
  EvalCase,
  EvalCaseResult,
  EvalRunSummary,
  CheckOutcome,
  Answerer,
  RunEvalsOptions,
} from './evals';
export {
  createEmbeddingProvider,
  OllamaEmbeddingProvider,
  OpenAIEmbeddingProvider,
} from './providers';
export {
  createLlmProvider,
  OllamaLlmProvider,
  AnthropicLlmProvider,
} from './providers/llm';
