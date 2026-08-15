import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import {
  Shop,
  ShopSchema,
  Product,
  ProductSchema,
  UsedUnit,
  UsedUnitSchema,
  Policy,
  PolicySchema,
} from './index';

jest.setTimeout(120_000); // first run downloads the mongod binary

describe('schemas', () => {
  let mongod: MongoMemoryServer;
  let conn: Connection;
  let ShopModel: Model<Shop>;
  let ProductModel: Model<Product>;
  let UsedUnitModel: Model<UsedUnit>;
  let PolicyModel: Model<Policy>;

  const shopId = new Types.ObjectId();
  const productId = new Types.ObjectId();

  const validShop = () => ({
    name: { bn: 'টেক মহল', en: 'Tech Mohol' },
    slug: 'tech-mohol',
    contactPhone: '01700000000',
    pickupPoint: 'Chattogram',
    courierFees: { insideDhakaPoisha: 8000, outsideDhakaPoisha: 15000 },
  });

  const validProduct = () => ({
    shopId,
    name: 'TP-Link Archer C6',
    category: 'Router',
    condition: 'new',
    pricePoisha: 289900,
    stock: 5,
    warrantyMonths: 12,
    specs: [{ label: 'Band', value: 'Dual-band AC1200' }],
  });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    conn = (await mongoose.createConnection(mongod.getUri()).asPromise())!;
    ShopModel = conn.model(Shop.name, ShopSchema);
    ProductModel = conn.model(Product.name, ProductSchema);
    UsedUnitModel = conn.model(UsedUnit.name, UsedUnitSchema);
    PolicyModel = conn.model(Policy.name, PolicySchema);
    // Build unique indexes so duplicate tests actually fail on insert.
    await Promise.all([
      ShopModel.init(),
      ProductModel.init(),
      UsedUnitModel.init(),
      PolicyModel.init(),
    ]);
  });

  afterAll(async () => {
    await conn.close();
    await mongod.stop();
  });

  describe('Shop', () => {
    afterEach(() => ShopModel.deleteMany({}));

    it('saves a valid shop', async () => {
      const shop = await ShopModel.create(validShop());
      expect(shop.slug).toBe('tech-mohol');
      expect(shop.courierFees.insideDhakaPoisha).toBe(8000);
    });

    it('requires bn and en names, slug, phone and courier fees', async () => {
      await expect(ShopModel.create({})).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
      await expect(
        ShopModel.create({ ...validShop(), name: { en: 'Only English' } }),
      ).rejects.toThrow(/name\.bn/);
    });

    it('rejects slugs that are not URL-safe', async () => {
      await expect(
        ShopModel.create({ ...validShop(), slug: 'Tech Mohol!' }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
    });

    it('enforces slug uniqueness', async () => {
      await ShopModel.create(validShop());
      await expect(ShopModel.create(validShop())).rejects.toThrow(/duplicate/i);
    });

    it('rejects non-integer and negative courier fees', async () => {
      await expect(
        ShopModel.create({
          ...validShop(),
          courierFees: { insideDhakaPoisha: 80.5, outsideDhakaPoisha: 15000 },
        }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
      await expect(
        ShopModel.create({
          ...validShop(),
          courierFees: { insideDhakaPoisha: -1, outsideDhakaPoisha: 15000 },
        }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
    });
  });

  describe('Product', () => {
    afterEach(() => ProductModel.deleteMany({}));

    it('saves a valid product and lowercases the category', async () => {
      const product = await ProductModel.create(validProduct());
      expect(product.category).toBe('router');
      expect(product.pricePoisha).toBe(289900);
      expect(product.specs).toHaveLength(1);
    });

    it('requires shopId', async () => {
      const { shopId: _omitted, ...withoutShop } = validProduct();
      await expect(ProductModel.create(withoutShop)).rejects.toThrow(
        /shopId/,
      );
    });

    it('only allows the new / pre-owned conditions', async () => {
      await expect(
        ProductModel.create({ ...validProduct(), condition: 'refurbished' }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
      const preOwned = await ProductModel.create({
        ...validProduct(),
        condition: 'pre-owned',
      });
      expect(preOwned.condition).toBe('pre-owned');
    });

    it('rejects float prices — poisha are integers', async () => {
      await expect(
        ProductModel.create({ ...validProduct(), pricePoisha: 2899.99 }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
    });

    it('rejects negative price and stock, defaults stock to 0', async () => {
      await expect(
        ProductModel.create({ ...validProduct(), pricePoisha: -1 }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
      await expect(
        ProductModel.create({ ...validProduct(), stock: -3 }),
      ).rejects.toThrow(mongoose.Error.ValidationError);

      const { stock: _omitted, ...withoutStock } = validProduct();
      const product = await ProductModel.create(withoutStock);
      expect(product.stock).toBe(0);
    });
  });

  describe('UsedUnit', () => {
    afterEach(() => UsedUnitModel.deleteMany({}));

    const validUnit = () => ({
      productId,
      shopId,
      healthPercent: 92,
      grade: 'A',
      testNotes: 'CrystalDiskInfo 98% health, no bad sectors',
      warrantyStart: new Date('2026-08-01'),
    });

    it('saves a valid unit and auto-generates a publicSlug', async () => {
      const unit = await UsedUnitModel.create(validUnit());
      expect(unit.publicSlug).toMatch(/^[A-Za-z0-9_-]{9}$/);
    });

    it('generates distinct publicSlugs per unit', async () => {
      const a = await UsedUnitModel.create(validUnit());
      const b = await UsedUnitModel.create(validUnit());
      expect(a.publicSlug).not.toBe(b.publicSlug);
    });

    it('requires productId and shopId', async () => {
      await expect(
        UsedUnitModel.create({ healthPercent: 90, grade: 'A' }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
    });

    it('bounds healthPercent to 0-100 integers', async () => {
      await expect(
        UsedUnitModel.create({ ...validUnit(), healthPercent: 101 }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
      await expect(
        UsedUnitModel.create({ ...validUnit(), healthPercent: -5 }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
      await expect(
        UsedUnitModel.create({ ...validUnit(), healthPercent: 91.5 }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
    });

    it('only allows grades A, B or C', async () => {
      await expect(
        UsedUnitModel.create({ ...validUnit(), grade: 'D' }),
      ).rejects.toThrow(mongoose.Error.ValidationError);
    });
  });

  describe('Policy', () => {
    afterEach(() => PolicyModel.deleteMany({}));

    it('saves a valid policy entry', async () => {
      const policy = await PolicyModel.create({
        shopId,
        title: 'Delivery',
        body: 'Inside Dhaka 1-2 days, outside 2-4 days. Courier: Steadfast.',
      });
      expect(policy.title).toBe('Delivery');
    });

    it('requires shopId, title and body', async () => {
      await expect(PolicyModel.create({ shopId })).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
      await expect(
        PolicyModel.create({ title: 'Delivery', body: 'x' }),
      ).rejects.toThrow(/shopId/);
    });
  });
});
