import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ShopModule } from '../shop/shop.module';
import { PublicModule } from '../public/public.module';
import { OrdersModule } from '../orders/orders.module';
import { CouponsModule } from '../coupons/coupons.module';
import { CatalogueModule } from './catalogue.module';
import { resolveUnit, normaliseVariants, variantLabel } from './variants.util';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

describe('variants.util', () => {
  it('resolves a plain product as its own single unit', () => {
    const unit = resolveUnit({ pricePoisha: 1000, stock: 5, buyPricePoisha: 600 });
    expect(unit).toEqual({
      variantId: null,
      label: '',
      pricePoisha: 1000,
      stock: 5,
      buyPricePoisha: 600,
    });
  });

  it('refuses to sell a variant product without a choice, or with a stale one', () => {
    const product = {
      pricePoisha: 1000,
      stock: 5,
      variants: [{ values: ['8 GB'], pricePoisha: 1500, stock: 2, buyPricePoisha: 0 }],
    };
    expect(() => resolveUnit(product)).toThrow(/Choose an option/);
    expect(() => resolveUnit(product, '65b000000000000000000000')).toThrow(/no longer available/);
  });

  it('labels a two-axis variant', () => {
    expect(variantLabel({ values: ['8 GB', 'Black'] })).toBe('8 GB / Black');
    expect(variantLabel({ values: ['8 GB', ''] })).toBe('8 GB');
  });

  it('rejects variant grids that would render a broken picker', () => {
    const opts = [{ name: 'RAM', values: ['4 GB', '8 GB'] }];
    const v = (values: string[]) => ({ values, pricePoisha: 100 });

    expect(() => normaliseVariants(opts, [v(['16 GB'])])).toThrow(/not one of the RAM/);
    expect(() => normaliseVariants(opts, [v(['4 GB']), v(['4 GB'])])).toThrow(/Duplicate/);
    expect(() => normaliseVariants(opts, [v(['4 GB', 'Black'])])).toThrow(/one value per option/);
    expect(() => normaliseVariants(opts, [])).toThrow(/at least one variant/);
    expect(() => normaliseVariants([], [v(['4 GB'])])).toThrow(/Add an option/);
    expect(() =>
      normaliseVariants([{ name: 'RAM', values: ['4 GB', '4 GB'] }], [v(['4 GB'])]),
    ).toThrow(/repeated value/);
  });
});

/**
 * Variants end to end: a product with RAM 4 GB / 8 GB behaves like two
 * sellable things, while every product without options behaves exactly as
 * it did before.
 */
describe('product variants (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let ramId: string;
  let plainId: string;
  let v4: string;
  let v8: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const slug = 'variant-shop';

  const ramProduct = () =>
    request(app.getHttpServer()).get(`/products/${ramId}`).set(auth());

  beforeAll(async () => {
    process.env.PUBLIC_ORDER_RATE_LIMIT = '100';
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        ShopModule,
        DiscountsModule,
        AnalyticsModule,
        OrdersModule,
        CouponsModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'variants@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Variant Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const ram = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'DDR4 Laptop RAM',
        category: 'ram',
        condition: 'new',
        pricePoisha: 1, // ignored: derived from the variants
        options: [{ name: 'RAM', values: ['4 GB', '8 GB'] }],
        variants: [
          { values: ['4 GB'], pricePoisha: 180000, stock: 3, buyPricePoisha: 140000 },
          { values: ['8 GB'], pricePoisha: 320000, stock: 2, buyPricePoisha: 250000 },
        ],
      })
      .expect(201);
    ramId = ram.body.id;
    v4 = ram.body.variants.find((v: { label: string }) => v.label === '4 GB').id;
    v8 = ram.body.variants.find((v: { label: string }) => v.label === '8 GB').id;

    const plain = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 289900, stock: 4 })
      .expect(201);
    plainId = plain.body.id;
  });

  afterAll(async () => {
    delete process.env.PUBLIC_ORDER_RATE_LIMIT;
    await app.close();
    await mongod.stop();
  });

  it('derives the product price from the cheapest variant and stock from the sum', async () => {
    const res = await ramProduct().expect(200);
    expect(res.body.pricePoisha).toBe(180000); // "from ৳1800"
    expect(res.body.stock).toBe(5); // 3 + 2
  });

  it('leaves a product without options completely unchanged', async () => {
    const res = await request(app.getHttpServer()).get(`/products/${plainId}`).set(auth()).expect(200);
    expect(res.body).toMatchObject({ pricePoisha: 289900, stock: 4, options: [], variants: [] });

    // …and it still orders with no variant chosen.
    const order = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ productId: plainId, qty: 1, buyerName: 'R', buyerPhone: '01911111111', channel: 'pickup' })
      .expect(201);
    expect(order.body.subtotalPoisha).toBe(289900);
  });

  it('publishes per-variant prices to the storefront, hiding exact stock', async () => {
    const res = await request(app.getHttpServer()).get(`/public/shops/${slug}`).expect(200);
    const ram = res.body.products.find((p: { id: string }) => p.id === ramId);
    expect(ram.pricePoisha).toBe(180000);
    expect(ram.options).toEqual([{ name: 'RAM', values: ['4 GB', '8 GB'] }]);
    expect(ram.variants).toEqual([
      { id: v4, values: ['4 GB'], label: '4 GB', pricePoisha: 180000, inStock: true },
      { id: v8, values: ['8 GB'], label: '8 GB', pricePoisha: 320000, inStock: true },
    ]);
    expect(JSON.stringify(ram.variants)).not.toContain('buyPrice');
  });

  it('charges the chosen variant, snapshots its label, and moves only its stock', async () => {
    const res = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ productId: ramId, variantId: v8, qty: 1, buyerName: 'R', buyerPhone: '01922222222', channel: 'pickup' })
      .expect(201);
    expect(res.body.subtotalPoisha).toBe(320000); // the 8 GB price, not "from"

    // A storefront request holds stock until the seller confirms.
    await request(app.getHttpServer())
      .patch(`/orders/${res.body.orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);

    const after = await ramProduct().expect(200);
    const by = (label: string) =>
      after.body.variants.find((v: { label: string }) => v.label === label);
    expect(by('8 GB').stock).toBe(1); // 2 - 1
    expect(by('4 GB').stock).toBe(3); // untouched
    expect(after.body.stock).toBe(4); // aggregate follows

    const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
    const order = list.body.find((o: { id: string }) => o.id === res.body.orderId);
    expect(order.items[0]).toMatchObject({ name: 'DDR4 Laptop RAM', variantLabel: '8 GB' });
  });

  it('blocks a sold-out variant even while the other one has stock', async () => {
    // Take the last 8 GB.
    const last = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ productId: ramId, variantId: v8, qty: 1, buyerName: 'R', buyerPhone: '01933333333', channel: 'pickup' })
      .expect(201);
    await request(app.getHttpServer()).patch(`/orders/${last.body.orderId}`).set(auth()).send({ status: 'pending' }).expect(200);

    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ productId: ramId, variantId: v8, qty: 1, buyerName: 'R', buyerPhone: '01944444444', channel: 'pickup' })
      .expect(400);

    // 4 GB still sells — the product is NOT out of stock as a whole.
    const four = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ productId: ramId, variantId: v4, qty: 1, buyerName: 'R', buyerPhone: '01955555555', channel: 'pickup' })
      .expect(201);
    // Confirm it so the report below has a settled sale of each variant.
    await request(app.getHttpServer())
      .patch(`/orders/${four.body.orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);
  });

  it('requires a choice, and rejects an unknown one', async () => {
    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ productId: ramId, qty: 1, buyerName: 'R', buyerPhone: '01966666666', channel: 'pickup' })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({
        productId: ramId, variantId: '65b000000000000000000000', qty: 1,
        buyerName: 'R', buyerPhone: '01966666666', channel: 'pickup',
      })
      .expect(400);
  });

  it('restores the right variant when an order comes back', async () => {
    const before = (await ramProduct()).body.variants.find((v: { label: string }) => v.label === '4 GB').stock;
    const res = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ productId: ramId, variantId: v4, qty: 1, buyerName: 'R', buyerPhone: '01977777777', channel: 'pickup' })
      .expect(201);
    const id = res.body.orderId;
    await request(app.getHttpServer()).patch(`/orders/${id}`).set(auth()).send({ status: 'pending' }).expect(200);
    await request(app.getHttpServer()).patch(`/orders/${id}`).set(auth()).send({ status: 'cancelled' }).expect(200);

    const after = (await ramProduct()).body.variants.find((v: { label: string }) => v.label === '4 GB').stock;
    expect(after).toBe(before);
  });

  describe('coupons price against the chosen variant', () => {
    // Regression: the product's own price is the CHEAPEST variant, so a
    // coupon priced from it takes 10% of ৳1800 off an ৳3200 purchase, and a
    // minimum-order rule judges the wrong subtotal.
    // Its own product: the shared RAM one is deliberately sold out by the
    // stock tests above, and the expensive variant is the whole point here.
    let cid: string;
    let c4: string;
    let c8: string;

    beforeAll(async () => {
      const product = await request(app.getHttpServer())
        .post('/products')
        .set(auth())
        .send({
          name: 'Coupon Test RAM',
          category: 'ram',
          condition: 'new',
          pricePoisha: 1,
          options: [{ name: 'RAM', values: ['4 GB', '8 GB'] }],
          variants: [
            { values: ['4 GB'], pricePoisha: 180000, stock: 20 },
            { values: ['8 GB'], pricePoisha: 320000, stock: 20 },
          ],
        })
        .expect(201);
      cid = product.body.id;
      c4 = product.body.variants.find((v: { label: string }) => v.label === '4 GB').id;
      c8 = product.body.variants.find((v: { label: string }) => v.label === '8 GB').id;

      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({
          code: 'TEN', type: 'percent', value: 10,
          startsAt: new Date(Date.now() - 86_400_000).toISOString(),
          endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        })
        .expect(201);
      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({
          code: 'BIG', type: 'flat', value: 5000, minOrderPoisha: 300000,
          startsAt: new Date(Date.now() - 86_400_000).toISOString(),
          endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        })
        .expect(201);
    });

    const preview = (variantId: string, code = 'TEN') =>
      request(app.getHttpServer())
        .post(`/public/shops/${slug}/coupons/preview`)
        .send({ code, productId: cid, variantId, qty: 1 });

    it('takes the percentage off the variant price, not the "from" price', async () => {
      const eight = await preview(c8).expect(201);
      expect(eight.body).toMatchObject({ valid: true, discountPoisha: 32000 });

      const four = await preview(c4).expect(201);
      expect(four.body).toMatchObject({ valid: true, discountPoisha: 18000 });
    });

    it('judges a minimum-order rule on the variant subtotal', async () => {
      // ৳3200 clears the ৳3000 minimum; ৳1800 does not.
      const eight = await preview(c8, 'BIG').expect(201);
      expect(eight.body.valid).toBe(true);

      const four = await preview(c4, 'BIG').expect(201);
      expect(four.body.valid).toBe(false);
    });

    it('charges the variant-priced discount on the order itself', async () => {
      const res = await request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders`)
        .send({
          productId: cid, variantId: c8, qty: 1, couponCode: 'TEN',
          buyerName: 'R', buyerPhone: '01988888888', channel: 'pickup',
        })
        .expect(201);
      expect(res.body.couponDiscountPoisha).toBe(32000);
      expect(res.body.subtotalPoisha).toBe(320000 - 32000);
    });

    it('refuses to guess when no variant is given', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/coupons/preview`)
        .send({ code: 'TEN', productId: cid, qty: 1 })
        .expect(400);
    });
  });

  it('reports best sellers per variant, not lumped by product', async () => {
    const res = await request(app.getHttpServer()).get('/analytics/summary').set(auth()).expect(200);
    const names = res.body.bestSellers.map((b: { name: string }) => b.name);
    // Two lines, not one lumped product — and only confirmed sales count,
    // so the cancelled and still-requested orders above are absent.
    expect(names).toContain('DDR4 Laptop RAM (8 GB)');
    expect(names).toContain('DDR4 Laptop RAM (4 GB)');
  });

  it('keeps an edit that does not mention variants from flattening them', async () => {
    await request(app.getHttpServer())
      .patch(`/products/${ramId}`)
      .set(auth())
      .send({ name: 'DDR4 Laptop RAM (2666MHz)' })
      .expect(200);
    const res = await ramProduct().expect(200);
    expect(res.body.variants).toHaveLength(2);
    expect(res.body.name).toBe('DDR4 Laptop RAM (2666MHz)');
  });

  it('clearing the options turns it back into a plain product', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/products/${ramId}`)
      .set(auth())
      .send({ options: [], variants: [], pricePoisha: 200000, stock: 7 })
      .expect(200);
    expect(res.body).toMatchObject({ options: [], variants: [], pricePoisha: 200000, stock: 7 });
  });
});
