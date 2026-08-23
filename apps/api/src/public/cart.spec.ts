import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { CouponsModule } from '../coupons/coupons.module';
import { ShopModule } from '../shop/shop.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicModule } from './public.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/**
 * Multi-item checkout. A buyer wanting a router and a cable used to place
 * two orders and pay two courier fees.
 */
describe('multi-item cart (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let routerId: string;
  let cableId: string;
  let ramId: string;
  let ram8: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const slug = 'cart-shop';
  const order = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post(`/public/shops/${slug}/orders`).send(body);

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
        CouponsModule,
        OrdersModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'cart@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Cart Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ courierFees: { insideDhakaPoisha: 8000, outsideDhakaPoisha: 15000 } })
      .expect(200);

    const make = async (name: string, category: string, price: number, stock: number) => {
      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth())
        .send({ name, category, condition: 'new', pricePoisha: price, stock })
        .expect(201);
      return res.body.id as string;
    };
    routerId = await make('Archer C6', 'router', 300000, 10);
    cableId = await make('Cat6 Cable', 'cable', 50000, 10);

    const ram = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'DDR4 RAM',
        category: 'ram',
        condition: 'new',
        pricePoisha: 1,
        options: [{ name: 'RAM', values: ['4 GB', '8 GB'] }],
        variants: [
          { values: ['4 GB'], pricePoisha: 180000, stock: 5 },
          { values: ['8 GB'], pricePoisha: 320000, stock: 5 },
        ],
      })
      .expect(201);
    ramId = ram.body.id;
    ram8 = ram.body.variants.find((v: { label: string }) => v.label === '8 GB').id;
  });

  afterAll(async () => {
    delete process.env.PUBLIC_ORDER_RATE_LIMIT;
    await app.close();
    await mongod.stop();
  });

  it('takes several products in one order, with one courier fee', async () => {
    const res = await order({
      items: [
        { productId: routerId, qty: 1 },
        { productId: cableId, qty: 2 },
      ],
      buyerName: 'Rahim',
      buyerPhone: '01911111111',
      channel: 'courier',
      address: 'House 1',
      district: 'Dhaka',
      thana: 'Mirpur',
    }).expect(201);

    expect(res.body.subtotalPoisha).toBe(300000 + 50000 * 2);
    // One parcel, one fee — the whole point of a basket.
    expect(res.body.courierPoisha).toBe(8000);

    const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
    const created = list.body.find((o: { id: string }) => o.id === res.body.orderId);
    expect(created.items).toHaveLength(2);
    expect(created.items.map((i: { name: string }) => i.name).sort()).toEqual([
      'Archer C6',
      'Cat6 Cable',
    ]);
  });

  it('mixes a variant line with a plain one', async () => {
    const res = await order({
      items: [
        { productId: ramId, variantId: ram8, qty: 1 },
        { productId: cableId, qty: 1 },
      ],
      buyerName: 'Rahim',
      buyerPhone: '01911111112',
      channel: 'pickup',
    }).expect(201);
    expect(res.body.subtotalPoisha).toBe(320000 + 50000);

    const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
    const created = list.body.find((o: { id: string }) => o.id === res.body.orderId);
    const ram = created.items.find((i: { name: string }) => i.name === 'DDR4 RAM');
    expect(ram.variantLabel).toBe('8 GB');
  });

  it('still accepts a single-product buy-now, so older clients keep working', async () => {
    const res = await order({
      productId: routerId,
      qty: 1,
      buyerName: 'Rahim',
      buyerPhone: '01911111113',
      channel: 'pickup',
    }).expect(201);
    expect(res.body.subtotalPoisha).toBe(300000);
  });

  it('fails the whole basket when one line cannot be filled', async () => {
    // Nothing should be created — a half-filled order is worse than none.
    const before = (await request(app.getHttpServer()).get('/orders').set(auth())).body.length;
    await order({
      items: [
        { productId: routerId, qty: 1 },
        { productId: ramId, variantId: ram8, qty: 99 }, // more than stock
      ],
      buyerName: 'Rahim',
      buyerPhone: '01911111114',
      channel: 'pickup',
    }).expect(400);
    const after = (await request(app.getHttpServer()).get('/orders').set(auth())).body.length;
    expect(after).toBe(before);
  });

  it('rejects an empty basket', async () => {
    await order({
      items: [],
      buyerName: 'Rahim',
      buyerPhone: '01911111115',
      channel: 'pickup',
    }).expect(400);
    await order({
      buyerName: 'Rahim',
      buyerPhone: '01911111115',
      channel: 'pickup',
    }).expect(400);
  });

  it('decrements each line, including the right variant', async () => {
    const stockOf = async (id: string) =>
      (await request(app.getHttpServer()).get(`/products/${id}`).set(auth())).body;

    const cableBefore = (await stockOf(cableId)).stock;
    const ramBefore = (await stockOf(ramId)).variants;
    const eightBefore = ramBefore.find((v: { label: string }) => v.label === '8 GB').stock;
    const fourBefore = ramBefore.find((v: { label: string }) => v.label === '4 GB').stock;
    const res = await order({
      items: [
        { productId: cableId, qty: 2 },
        { productId: ramId, variantId: ram8, qty: 1 },
      ],
      buyerName: 'Rahim',
      buyerPhone: '01911111116',
      channel: 'pickup',
    }).expect(201);
    await request(app.getHttpServer())
      .patch(`/orders/${res.body.orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);

    expect((await stockOf(cableId)).stock).toBe(cableBefore - 2);
    const ram = await stockOf(ramId);
    // Only the ordered variant moves; its sibling is untouched.
    expect(ram.variants.find((v: { label: string }) => v.label === '8 GB').stock).toBe(
      eightBefore - 1,
    );
    expect(ram.variants.find((v: { label: string }) => v.label === '4 GB').stock).toBe(
      fourBefore,
    );
  });

  describe('coupons across a basket', () => {
    beforeAll(async () => {
      const window = {
        startsAt: new Date(Date.now() - 86_400_000).toISOString(),
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({ code: 'ALL10', type: 'percent', value: 10, ...window })
        .expect(201);
      // Scoped to routers only.
      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({ code: 'ROUTER10', type: 'percent', value: 10, categories: ['router'], ...window })
        .expect(201);
    });

    const preview = (code: string) =>
      request(app.getHttpServer())
        .post(`/public/shops/${slug}/coupons/preview`)
        .send({
          code,
          items: [
            { productId: routerId, qty: 1 }, // ৳3000
            { productId: cableId, qty: 1 }, // ৳500
          ],
        });

    it('applies an unscoped code to the whole basket', async () => {
      const res = await preview('ALL10').expect(201);
      expect(res.body).toMatchObject({ valid: true, discountPoisha: 35000 }); // 10% of ৳3500
    });

    it('applies a scoped code only to the lines it covers', async () => {
      // 10% of the router alone (৳300), not of the ৳3500 basket.
      const res = await preview('ROUTER10').expect(201);
      expect(res.body).toMatchObject({ valid: true, discountPoisha: 30000 });
    });

    it('charges the scoped discount on the order itself', async () => {
      const res = await order({
        items: [
          { productId: routerId, qty: 1 },
          { productId: cableId, qty: 1 },
        ],
        couponCode: 'ROUTER10',
        buyerName: 'Rahim',
        buyerPhone: '01911111117',
        channel: 'pickup',
      }).expect(201);
      expect(res.body.couponDiscountPoisha).toBe(30000);
      expect(res.body.subtotalPoisha).toBe(350000 - 30000);
    });
  });
});
