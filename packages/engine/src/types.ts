/** Engine-wide types. Plain TS — no Nest/Next imports (see CLAUDE.md). */

export type EntityType = 'product' | 'policy';

/** One retrievable unit of knowledge: one product or one policy entry. */
export interface ChunkSource {
  entityType: EntityType;
  entityId: string;
  shopId: string;
  text: string;
  meta: Record<string, unknown>;
}

export interface RetrievedChunk {
  entityType: EntityType;
  entityId: string;
  text: string;
  meta: Record<string, unknown>;
  score: number;
}

/**
 * Swappable embedding backend (CLAUDE.md: providers behind interfaces,
 * selected by EMBEDDING_PROVIDER). Switching providers changes the vector
 * space — a full re-ingest is required.
 */
export interface EmbeddingProvider {
  /** Stable identifier stored with each chunk, e.g. "ollama:bge-m3". */
  readonly id: string;

  /** Vector length; the search index is created with this dimension. */
  dimensions(): Promise<number>;

  /** Embed a batch of texts, preserving order. */
  embed(texts: string[]): Promise<number[][]>;
}

export interface EngineConfig {
  mongoUri: string;
  /** Defaults to the db name in the URI. */
  dbName?: string;
  embedding: EmbeddingProviderConfig;
  /** Optional — answer() throws without it; retrieval works regardless. */
  llm?: LlmProviderConfig;
}

export type EmbeddingProviderConfig =
  | { provider: 'ollama'; baseUrl?: string; model?: string }
  | { provider: 'openai'; apiKey: string; model?: string };

export type LlmProviderConfig =
  | { provider: 'ollama'; baseUrl?: string; model?: string }
  | { provider: 'anthropic'; apiKey: string; model?: string };

/** Swappable chat backend, selected by LLM_PROVIDER (see CLAUDE.md). */
export interface LlmProvider {
  /** e.g. "ollama:gemma3:4b" or "anthropic:claude-sonnet-5". */
  readonly id: string;

  /** Stream completion tokens for a system+user prompt pair. */
  stream(prompt: { system: string; user: string }): AsyncIterable<string>;

  /**
   * One-shot completion over an image (screenshot-to-order etc.). Optional:
   * adapters whose model cannot see images simply omit it.
   */
  vision?(
    prompt: { system: string; user: string },
    image: { base64: string; mimeType: string },
  ): Promise<string>;
}

export interface AnswerInput {
  shopId: string;
  question: string;
  /** Per-shop tone rules, appended to the grounding prompt. */
  styleRules?: string;
  /** Top-k chunks to retrieve, default 5. */
  k?: number;
  /**
   * Active sale prices by product entityId (integer poisha). Computed by the
   * caller at answer time so campaigns start/expire without re-embedding.
   */
  salePrices?: Record<string, number>;
}

export interface AnswerStream {
  /** Token stream — consume once. */
  stream: AsyncIterable<string>;
  /** Product chunks the answer is grounded on (policies excluded). */
  sources: RetrievedChunk[];
}

export interface IngestInput {
  shopId: string;
  /** When set, only these entity ids are re-embedded (partial re-ingest). */
  onlyEntityIds?: string[];
}

export interface IngestResult {
  shopId: string;
  chunksUpserted: number;
  chunksDeleted: number;
}

export interface RetrieveInput {
  shopId: string;
  query: string;
  /** Top-k results, default 5. */
  k?: number;
}
