/**
 * Integration test — runs against the docker containers (NOT in `pnpm test`):
 *
 *   docker compose up -d
 *   docker exec fcommerce-ollama ollama pull bge-m3
 *   pnpm --filter @fcommerce/engine test:int
 *
 * Uses the real vector index on mongodb-atlas-local and real bge-m3
 * embeddings, with a wait-for-index-sync helper before asserting.
 */
import { MongoClient, ObjectId } from 'mongodb';
import { createEngine, Engine } from './engine';

jest.setTimeout(300_000);

const MONGO_URI =
  process.env.MONGO_URI ?? 'mongodb://localhost:27018/?directConnection=true';
const DB_NAME = 'fcommerce_engine_test';
const OLLAMA_URL = process.env.OLLAMA_URL ?? 'http://localhost:11434';

const shopA = new ObjectId();
const shopB = new ObjectId();

// Realistic Tech Mohol-style catalogue entries for retrieval quality checks.
const productsA = [
  {
    _id: new ObjectId(),
    shopId: shopA,
    name: 'TP-Link Archer C6 AC1200 Dual Band Router',
    category: 'router',
    condition: 'new',
    pricePoisha: 289900,
    stock: 5,
    warrantyMonths: 12,
    warrantyNotes: 'Official warranty',
    pickupDiscountPoisha: 0,
    specs: [
      { label: 'Standard', value: 'AC1200 dual-band' },
      { label: 'Ports', value: '4x Gigabit LAN' },
    ],
    deletedAt: null,
  },
  {
    _id: new ObjectId(),
    shopId: shopA,
    name: 'HP EliteDesk 800 G3 Mini PC i5-6500T',
    category: 'mini pc',
    condition: 'pre-owned',
    pricePoisha: 1650000,
    stock: 2,
    warrantyMonths: 3,
    warrantyNotes: 'Shop warranty',
    pickupDiscountPoisha: 20000,
    specs: [
      { label: 'CPU', value: 'Intel Core i5-6500T' },
      { label: 'RAM', value: '8GB DDR4' },
      { label: 'Storage', value: '256GB NVMe SSD' },
    ],
    deletedAt: null,
  },
  {
    _id: new ObjectId(),
    shopId: shopA,
    name: 'Samsung 980 500GB NVMe M.2 SSD',
    category: 'ssd',
    condition: 'pre-owned',
    pricePoisha: 380000,
    stock: 1,
    warrantyMonths: 3,
    warrantyNotes: null,
    pickupDiscountPoisha: 0,
    specs: [{ label: 'Interface', value: 'PCIe 3.0 x4 NVMe' }],
    deletedAt: null,
  },
  {
    _id: new ObjectId(),
    shopId: shopA,
    name: 'Corsair Vengeance LPX 16GB DDR4 3200MHz RAM',
    category: 'ram',
    condition: 'new',
    pricePoisha: 520000,
    stock: 4,
    warrantyMonths: 6,
    warrantyNotes: null,
    pickupDiscountPoisha: 0,
    specs: [{ label: 'Speed', value: '3200MHz CL16' }],
    deletedAt: null,
  },
];

const policiesA = [
  {
    _id: new ObjectId(),
    shopId: shopA,
    title: 'Delivery',
    body: 'ঢাকার ভিতরে courier charge ৳80, ১-২ দিন। ঢাকার বাইরে ৳150, ২-৪ দিন। Courier: Steadfast.',
  },
  {
    _id: new ObjectId(),
    shopId: shopA,
    title: 'Advance payment',
    body: 'Courier order এর জন্য ১০০৳ advance বিকাশে দিতে হবে। Pickup এ advance লাগে না।',
  },
];

// The 10 queries (Bengali + English) → expected product/policy (top-3).
const CASES: Array<{ query: string; expectName: string }> = [
  { query: 'আর্চার সি৬ এর দাম কত?', expectName: 'Archer C6' },
  { query: 'archer c6 router price', expectName: 'Archer C6' },
  { query: 'মিনি পিসি আছে?', expectName: 'EliteDesk' },
  { query: 'i5 mini pc for office use', expectName: 'EliteDesk' },
  { query: '500gb nvme ssd দাম কত', expectName: 'Samsung 980' },
  { query: 'স্যামসাং এসএসডি আছে?', expectName: 'Samsung 980' },
  { query: '16gb ram এর দাম', expectName: 'Vengeance' },
  { query: 'ddr4 3200mhz memory', expectName: 'Vengeance' },
  { query: 'ডেলিভারি চার্জ কত?', expectName: 'Delivery' },
  { query: 'advance payment দিতে হবে?', expectName: 'Advance payment' },
];

describe('vector retrieval (integration)', () => {
  let client: MongoClient;
  let engine: Engine;

  beforeAll(async () => {
    // Fresh db per run.
    client = new MongoClient(MONGO_URI);
    await client.connect();
    await client.db(DB_NAME).dropDatabase();

    const db = client.db(DB_NAME);
    await db.collection('products').insertMany(productsA);
    await db.collection('policies').insertMany(policiesA);
    // Shop B decoy — must never appear in shop A results.
    await db.collection('products').insertOne({
      _id: new ObjectId(),
      shopId: shopB,
      name: 'TP-Link Archer C6 AC1200 Dual Band Router',
      category: 'router',
      condition: 'new',
      pricePoisha: 999900,
      stock: 1,
      warrantyMonths: 12,
      warrantyNotes: null,
      pickupDiscountPoisha: 0,
      specs: [],
      deletedAt: null,
    });

    engine = createEngine({
      mongoUri: MONGO_URI,
      dbName: DB_NAME,
      embedding: { provider: 'ollama', baseUrl: OLLAMA_URL },
    });

    await engine.ensureIndex();
    await engine.ingest({ shopId: shopA.toHexString() });
    await engine.ingest({ shopId: shopB.toHexString() });
    await engine.waitForIndexReady();
    await waitForSearchable(engine, shopA.toHexString(), 6);
  });

  afterAll(async () => {
    await engine?.close();
    await client?.close();
  });

  it('ingests one chunk per product and per policy', async () => {
    expect(await engine.countChunks(shopA.toHexString())).toBe(6);
    expect(await engine.countChunks(shopB.toHexString())).toBe(1);
  });

  it.each(CASES)('top-3 for "$query" includes $expectName', async ({ query, expectName }) => {
    const results = await engine.retrieve({
      shopId: shopA.toHexString(),
      query,
      k: 3,
    });
    const names = results.map((r) =>
      String(r.meta.name ?? r.meta.title ?? ''),
    );
    expect(names.join(' | ')).toContain(expectName);
  });

  it('never returns another shop’s chunks (tenancy in the engine)', async () => {
    const results = await engine.retrieve({
      shopId: shopB.toHexString(),
      query: 'archer c6 price',
      k: 5,
    });
    expect(results.length).toBeGreaterThan(0);
    // Shop B's Archer is ৳9999 — shop A's ৳2899 must not leak in.
    for (const r of results) {
      expect(r.meta.pricePoisha).toBe(999900);
    }
  });

  it('reflects a price edit after partial re-ingest without manual steps', async () => {
    const archer = productsA[0];
    await client
      .db(DB_NAME)
      .collection('products')
      .updateOne({ _id: archer._id }, { $set: { pricePoisha: 275000 } });

    await engine.ingest({
      shopId: shopA.toHexString(),
      onlyEntityIds: [archer._id.toHexString()],
    });

    await waitFor(async () => {
      const results = await engine.retrieve({
        shopId: shopA.toHexString(),
        query: 'আর্চার সি৬ এর দাম কত?',
        k: 3,
      });
      const hit = results.find((r) => String(r.meta.name).includes('Archer'));
      return hit?.meta.pricePoisha === 275000;
    }, 'price edit visible in retrieval');
  });

  it('removes the chunk when the product is soft-deleted', async () => {
    const samsung = productsA[2];
    await client
      .db(DB_NAME)
      .collection('products')
      .updateOne({ _id: samsung._id }, { $set: { deletedAt: new Date() } });

    await engine.ingest({
      shopId: shopA.toHexString(),
      onlyEntityIds: [samsung._id.toHexString()],
    });

    expect(await engine.countChunks(shopA.toHexString())).toBe(5);
  });
});

/** Poll retrieval until mongot has indexed at least `count` chunks. */
async function waitForSearchable(engine: Engine, shopId: string, count: number) {
  await waitFor(async () => {
    const results = await engine.retrieve({ shopId, query: 'probe', k: 20 });
    return results.length >= count;
  }, `${count} chunks searchable`);
}

async function waitFor(
  check: () => Promise<boolean>,
  label: string,
  timeoutMs = 60_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}
