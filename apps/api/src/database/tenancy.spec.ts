import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection } from 'mongoose';
import {
  Shop,
  ShopSchema,
  Product,
  ProductSchema,
  UsedUnit,
  UsedUnitSchema,
  Policy,
  PolicySchema,
} from '../schemas';
import { ShopRepository } from './repositories/shop.repository';
import { ProductRepository } from './repositories/product.repository';
import { UsedUnitRepository } from './repositories/used-unit.repository';
import { PolicyRepository } from './repositories/policy.repository';

jest.setTimeout(120_000);

/**
 * Proves the CLAUDE.md tenancy rule at the repository layer: a document of
 * shop B is invisible to every shop-A-scoped call — reads, lists, updates
 * and deletes all behave as if it does not exist.
 */
describe('multi-tenancy isolation', () => {
  let mongod: MongoMemoryServer;
  let conn: Connection;
  let shops: ShopRepository;
  let products: ProductRepository;
  let usedUnits: UsedUnitRepository;
  let policies: PolicyRepository;

  let shopA: string;
  let shopB: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    conn = await mongoose.createConnection(mongod.getUri()).asPromise();

    shops = new ShopRepository(conn.model(Shop.name, ShopSchema));
    products = new ProductRepository(conn.model(Product.name, ProductSchema));
    usedUnits = new UsedUnitRepository(conn.model(UsedUnit.name, UsedUnitSchema));
    policies = new PolicyRepository(conn.model(Policy.name, PolicySchema));

    const [a, b] = await Promise.all([
      shops.create({
        name: { bn: 'টেক মহল', en: 'Tech Mohol' },
        slug: 'tech-mohol',
        contactPhone: '01700000000',
      }),
      shops.create({
        name: { bn: 'অন্য দোকান', en: 'Other Shop' },
        slug: 'other-shop',
        contactPhone: '01800000000',
      }),
    ]);
    shopA = a._id.toString();
    shopB = b._id.toString();
  });

  afterAll(async () => {
    await conn.close();
    await mongod.stop();
  });

  afterEach(async () => {
    await Promise.all([
      conn.model(Product.name).deleteMany({}),
      conn.model(UsedUnit.name).deleteMany({}),
      conn.model(Policy.name).deleteMany({}),
    ]);
  });

  const someProduct = () =>
    products.create(shopB, {
      name: 'Samsung 980 500GB NVMe',
      category: 'SSD',
      condition: 'pre-owned',
      pricePoisha: 380000,
    });

  it("findById of another shop's product returns null", async () => {
    const other = await someProduct();
    expect(await products.findById(shopA, other._id)).toBeNull();
    expect(await products.findById(shopB, other._id)).not.toBeNull();
  });

  it("findAll only lists the calling shop's products", async () => {
    await someProduct();
    await products.create(shopA, {
      name: 'TP-Link Archer C6',
      category: 'Router',
      condition: 'new',
      pricePoisha: 289900,
    });

    const mine = await products.findAll(shopA);
    expect(mine).toHaveLength(1);
    expect(mine[0].name).toBe('TP-Link Archer C6');
  });

  it('cross-tenant update is a no-op returning null', async () => {
    const other = await someProduct();
    const result = await products.updateById(shopA, other._id, {
      pricePoisha: 100,
    });
    expect(result).toBeNull();

    const untouched = await products.findById(shopB, other._id);
    expect(untouched!.pricePoisha).toBe(380000);
  });

  it('cross-tenant soft delete is a no-op returning null', async () => {
    const other = await someProduct();
    expect(await products.softDeleteById(shopA, other._id)).toBeNull();
    expect(await products.findById(shopB, other._id)).not.toBeNull();
  });

  it('soft-deleted products vanish from reads but stay in the collection', async () => {
    const own = await products.create(shopA, {
      name: 'HP EliteDesk 800 G3 Mini',
      category: 'Mini PC',
      condition: 'pre-owned',
      pricePoisha: 1650000,
    });

    const deleted = await products.softDeleteById(shopA, own._id);
    expect(deleted!.deletedAt).toBeInstanceOf(Date);

    expect(await products.findById(shopA, own._id)).toBeNull();
    expect(await products.findAll(shopA)).toHaveLength(0);

    const raw = await conn.model(Product.name).findById(own._id);
    expect(raw).not.toBeNull();
  });

  it('used units are isolated the same way', async () => {
    const other = await someProduct();
    const unit = await usedUnits.create(shopB, {
      productId: other._id,
      healthPercent: 95,
      grade: 'A',
    });

    expect(await usedUnits.findById(shopA, unit._id)).toBeNull();
    expect(await usedUnits.findAllByProduct(shopA, other._id)).toHaveLength(0);
    expect(await usedUnits.findById(shopB, unit._id)).not.toBeNull();
  });

  it('policies are isolated the same way', async () => {
    const entry = await policies.create(shopB, {
      title: 'Advance payment',
      body: '১০০৳ advance for courier orders.',
    });

    expect(await policies.findById(shopA, entry._id)).toBeNull();
    expect(await policies.findAll(shopA)).toHaveLength(0);
    expect(await policies.findAll(shopB)).toHaveLength(1);
  });

  it('the public verification lookup intentionally works without shopId', async () => {
    const other = await someProduct();
    const unit = await usedUnits.create(shopB, {
      productId: other._id,
      healthPercent: 88,
      grade: 'B',
    });

    const found = await usedUnits.findByPublicSlug(unit.publicSlug);
    expect(found).not.toBeNull();
    expect(found!.shopId.toString()).toBe(shopB);
  });
});
