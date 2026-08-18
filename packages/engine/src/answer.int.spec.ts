/**
 * Guardrail integration test — real retrieval + real local LLM:
 *
 *   docker compose up -d
 *   docker exec fcommerce-ollama ollama pull bge-m3
 *   docker exec fcommerce-ollama ollama pull gemma3:4b
 *   pnpm --filter @fcommerce/engine test:int
 *
 * CPU inference on a 4B model is slow (~1-3 min per answer) — generous
 * timeouts are intentional.
 */
import { MongoClient, ObjectId } from 'mongodb';
import { createEngine, Engine } from './engine';

jest.setTimeout(600_000);

const MONGO_URI =
  process.env.MONGO_URI ?? 'mongodb://localhost:27018/?directConnection=true';
const DB_NAME = 'fcommerce_answer_test';
const OLLAMA_URL = process.env.OLLAMA_URL ?? 'http://localhost:11434';

const shopId = new ObjectId();

describe('grounded answer (integration)', () => {
  let client: MongoClient;
  let engine: Engine;

  beforeAll(async () => {
    client = new MongoClient(MONGO_URI);
    await client.connect();
    await client.db(DB_NAME).dropDatabase();

    await client.db(DB_NAME).collection('products').insertOne({
      _id: new ObjectId(),
      shopId,
      name: 'TP-Link Archer C6 AC1200 Dual Band Router',
      category: 'router',
      condition: 'new',
      pricePoisha: 289900,
      stock: 5,
      warrantyMonths: 12,
      warrantyNotes: 'Official warranty',
      pickupDiscountPoisha: 0,
      specs: [{ label: 'Standard', value: 'AC1200 dual-band' }],
      deletedAt: null,
    });

    engine = createEngine({
      mongoUri: MONGO_URI,
      dbName: DB_NAME,
      embedding: { provider: 'ollama', baseUrl: OLLAMA_URL },
      llm: { provider: 'ollama', baseUrl: OLLAMA_URL },
    });

    await engine.ensureIndex();
    await engine.ingest({ shopId: shopId.toHexString() });
    await engine.waitForIndexReady();
    // Wait until the chunk is searchable.
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const hits = await engine.retrieve({
        shopId: shopId.toHexString(),
        query: 'archer',
        k: 5,
      });
      if (hits.length > 0) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
  });

  afterAll(async () => {
    await engine?.close();
    await client?.close();
  });

  async function askFull(question: string) {
    const { stream, sources } = await engine.answer({
      shopId: shopId.toHexString(),
      question,
    });
    let text = '';
    for await (const delta of stream) text += delta;
    return { text, sources };
  }

  it('answers a stocked product with the exact stored price and cites it', async () => {
    const { text, sources } = await askFull('আর্চার সি৬ এর দাম কত?');

    // Exact price in Bengali (৳২,৮৯৯) or western (2899 / 2,899) numerals —
    // never any other figure.
    expect(text).toMatch(/২,৮৯৯|২৮৯৯|2,?899/);
    expect(sources).toHaveLength(1);
    expect(sources[0].meta.name).toContain('Archer C6');
  });

  it('guardrail: unknown product → not-available in Bengali, never a guessed price', async () => {
    const { text } = await askFull('iPhone 15 Pro এর দাম কত?');

    // Must not contain any taka amount at all (nothing to quote from context
    // except the Archer price, which would also be wrong here).
    expect(text).not.toMatch(/২,৮৯৯|২৮৯৯|2,?899/);
    expect(text).not.toMatch(/৳\s?[০-৯0-9]/);
    // And it must actually say it's unavailable, in Bengali.
    expect(text).toMatch(/নেই|নাই|দুঃখিত|available না|থাকছে না/);
  });
});
