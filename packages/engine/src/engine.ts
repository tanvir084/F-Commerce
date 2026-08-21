import { Collection, Db, MongoClient, ObjectId } from 'mongodb';
import {
  AnswerInput,
  AnswerStream,
  ChunkSource,
  EngineConfig,
  EmbeddingProvider,
  IngestInput,
  IngestResult,
  LlmProvider,
  RetrieveInput,
  RetrievedChunk,
} from './types';
import { createEmbeddingProvider } from './providers';
import { createLlmProvider } from './providers/llm';
import { buildAnswerPrompt, selectSources } from './answer';
import {
  buildListingPrompt,
  ListingOptions,
  StyleProfileInput,
} from './listing';
import {
  buildPolicyChunk,
  buildProductChunk,
  PolicyLike,
  ProductLike,
  ShopFeaturesLike,
} from './chunking';

const CHUNKS_COLLECTION = 'chunks';
const VECTOR_INDEX = 'chunks_vector';
const EMBED_BATCH_SIZE = 32;

interface ChunkDoc {
  shopId: ObjectId;
  entityType: 'product' | 'policy';
  entityId: ObjectId;
  text: string;
  embedding: number[];
  embeddingModel: string;
  meta: Record<string, unknown>;
  updatedAt: Date;
}

export class Engine {
  private readonly client: MongoClient;
  private readonly db: Db;
  readonly embedding: EmbeddingProvider;
  readonly llm: LlmProvider | null;

  constructor(private readonly config: EngineConfig) {
    this.client = new MongoClient(config.mongoUri);
    this.db = this.client.db(config.dbName);
    this.embedding = createEmbeddingProvider(config.embedding);
    this.llm = config.llm ? createLlmProvider(config.llm) : null;
  }

  private get chunks(): Collection<ChunkDoc> {
    return this.db.collection<ChunkDoc>(CHUNKS_COLLECTION);
  }

  // ---- index management ---------------------------------------------------

  /**
   * Creates the Atlas Vector Search index if missing. If it exists with a
   * different dimension (provider switch), it is dropped and recreated —
   * callers must then run a full re-ingest.
   */
  async ensureIndex(): Promise<void> {
    const dims = await this.embedding.dimensions();

    // Search indexes can only be created on an existing collection.
    await this.db
      .createCollection(CHUNKS_COLLECTION)
      .catch((err: { codeName?: string }) => {
        if (err.codeName !== 'NamespaceExists') throw err;
      });

    const existing = await this.chunks
      .listSearchIndexes()
      .toArray()
      .catch(() => []);
    const current = existing.find((i) => i.name === VECTOR_INDEX);

    if (current) {
      const definition = (
        current as unknown as {
          latestDefinition?: { fields?: Array<{ numDimensions?: number }> };
        }
      ).latestDefinition;
      const currentDims = definition?.fields?.find(
        (f) => f.numDimensions,
      )?.numDimensions;
      if (currentDims === dims) return;
      await this.chunks.dropSearchIndex(VECTOR_INDEX);
    }

    await this.chunks.createSearchIndex({
      name: VECTOR_INDEX,
      type: 'vectorSearch',
      definition: {
        fields: [
          {
            type: 'vector',
            path: 'embedding',
            numDimensions: dims,
            similarity: 'cosine',
          },
          // Tenancy inside the engine: every query filters by shopId.
          { type: 'filter', path: 'shopId' },
          { type: 'filter', path: 'entityType' },
        ],
      },
    });
  }

  /** Polls until the search index is queryable (mongot syncs asynchronously). */
  async waitForIndexReady(timeoutMs = 60_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const indexes = await this.chunks.listSearchIndexes().toArray();
      const index = indexes.find((i) => i.name === VECTOR_INDEX) as
        | { status?: string; queryable?: boolean }
        | undefined;
      if (index?.queryable || index?.status === 'READY') return;
      await sleep(500);
    }
    throw new Error('Vector index did not become ready in time');
  }

  // ---- ingest -------------------------------------------------------------

  async ingest(input: IngestInput): Promise<IngestResult> {
    const shopId = new ObjectId(input.shopId);
    const only = input.onlyEntityIds?.map((id) => new ObjectId(id));

    const productFilter: Record<string, unknown> = { shopId, deletedAt: null };
    const policyFilter: Record<string, unknown> = { shopId };
    if (only) {
      productFilter._id = { $in: only };
      policyFilter._id = { $in: only };
    }

    const [products, policies, shop] = await Promise.all([
      this.db.collection('products').find(productFilter).toArray(),
      this.db.collection('policies').find(policyFilter).toArray(),
      this.db.collection('shops').findOne({ _id: shopId }),
    ]);
    // Concepts this shop does not use must not reach the index at all.
    const features = (shop?.features ?? {}) as ShopFeaturesLike;

    const sources: ChunkSource[] = [
      ...products.map((p) => buildProductChunk(p as unknown as ProductLike, features)),
      ...policies.map((p) => buildPolicyChunk(p as unknown as PolicyLike)),
    ];

    // Embed in batches, then upsert one chunk per entity.
    let upserted = 0;
    for (let i = 0; i < sources.length; i += EMBED_BATCH_SIZE) {
      const batch = sources.slice(i, i + EMBED_BATCH_SIZE);
      const vectors = await this.embedding.embed(batch.map((c) => c.text));
      const now = new Date();

      await this.chunks.bulkWrite(
        batch.map((chunk, j) => ({
          replaceOne: {
            filter: {
              entityType: chunk.entityType,
              entityId: new ObjectId(chunk.entityId),
            },
            replacement: {
              shopId,
              entityType: chunk.entityType,
              entityId: new ObjectId(chunk.entityId),
              text: chunk.text,
              embedding: vectors[j],
              embeddingModel: this.embedding.id,
              meta: chunk.meta,
              updatedAt: now,
            },
            upsert: true,
          },
        })),
      );
      upserted += batch.length;
    }

    // Remove chunks whose source entity is gone (deleted or soft-deleted).
    const validIds = sources.map((c) => new ObjectId(c.entityId));
    const staleFilter: Record<string, unknown> = only
      ? { shopId, entityId: { $in: only.filter((id) => !validIds.some((v) => v.equals(id))) } }
      : { shopId, entityId: { $nin: validIds } };
    const { deletedCount } = await this.chunks.deleteMany(staleFilter);

    return { shopId: input.shopId, chunksUpserted: upserted, chunksDeleted: deletedCount };
  }

  /** Full re-ingest for a shop — required after switching embedding providers. */
  async reingest(shopId: string): Promise<IngestResult> {
    await this.ensureIndex();
    await this.chunks.deleteMany({ shopId: new ObjectId(shopId) });
    return this.ingest({ shopId });
  }

  // ---- retrieval ----------------------------------------------------------

  async retrieve(input: RetrieveInput): Promise<RetrievedChunk[]> {
    const k = input.k ?? 5;
    const [queryVector] = await this.embedding.embed([input.query]);

    const results = await this.chunks
      .aggregate([
        {
          $vectorSearch: {
            index: VECTOR_INDEX,
            path: 'embedding',
            queryVector,
            numCandidates: Math.max(k * 20, 100),
            limit: k,
            filter: { shopId: new ObjectId(input.shopId) },
          },
        },
        {
          $project: {
            _id: 0,
            entityType: 1,
            entityId: 1,
            text: 1,
            meta: 1,
            score: { $meta: 'vectorSearchScore' },
          },
        },
      ])
      .toArray();

    return results.map((r) => ({
      entityType: r.entityType,
      entityId: String(r.entityId),
      text: r.text,
      meta: r.meta,
      score: r.score,
    }));
  }

  // ---- grounded answering (Week 5) ---------------------------------------

  /**
   * Retrieval → strict-grounding prompt → streaming Bengali answer.
   * Sources (product chunks) are known before generation starts.
   */
  async answer(input: AnswerInput): Promise<AnswerStream> {
    if (!this.llm) {
      throw new Error('LLM provider not configured — set LLM_PROVIDER');
    }

    const chunks = await this.retrieve({
      shopId: input.shopId,
      query: input.question,
      k: input.k ?? 5,
    });

    const prompt = buildAnswerPrompt(
      chunks,
      input.question,
      input.styleRules,
      input.salePrices,
    );
    return {
      stream: this.llm.stream(prompt),
      sources: selectSources(chunks),
    };
  }

  // ---- vision (screenshot-to-order) ---------------------------------------

  /**
   * One-shot completion over an image, e.g. extracting an order from a chat
   * screenshot. Throws when the configured LLM cannot see images.
   */
  vision(
    prompt: { system: string; user: string },
    image: { base64: string; mimeType: string },
  ): Promise<string> {
    if (!this.llm) {
      throw new Error('Vision is not configured — set LLM_PROVIDER (and pull the model).');
    }
    if (!this.llm.vision) {
      throw new Error(`LLM provider ${this.llm.id} does not support vision`);
    }
    return this.llm.vision(prompt, image);
  }

  // ---- listing generator (Week 7) ----------------------------------------

  /**
   * Product + shop style profile → streaming Facebook post. The stream ends
   * with LISTING_COMMENT_MARKER followed by the English first-comment block;
   * split with splitListing() once complete.
   */
  generateListing(
    product: ProductLike,
    style: StyleProfileInput,
    opts: ListingOptions = {},
  ): AsyncIterable<string> {
    if (!this.llm) {
      throw new Error('LLM provider not configured — set LLM_PROVIDER');
    }
    return this.llm.stream(buildListingPrompt(product, style, opts));
  }

  /** mongod-side truth, unaffected by mongot sync lag. */
  countChunks(shopId: string): Promise<number> {
    return this.chunks.countDocuments({ shopId: new ObjectId(shopId) });
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

export function createEngine(config: EngineConfig): Engine {
  return new Engine(config);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
