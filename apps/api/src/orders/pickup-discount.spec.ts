import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ShopModule } from '../shop/shop.module';
import { PublicModule } from '../public/public.module';
import { OrdersModule } from './orders.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/**
 * "৳50 off if you collect it yourself" — set once for the shop, overridable
 * per product, and identical whether the buyer orders on the storefront or
 * the seller types the order in from a chat.
 */
describe('pickup discount (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let defaultId: string;
  let ownAmountId: string;
  let excludedId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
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
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'pickup@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Pickup Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    // ৳50 off any order the buyer collects.
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ pickupDiscountPoisha: 5000 })
      .expect(200);

    const make = async (name: string, pickupDiscountPoisha?: number | null) => {
      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth())
        .send({
          name,
          category: 'router',
          condition: 'new',
          pricePoisha: 100000,
          stock: 10,
          ...(pickupDiscountPoisha === undefined ? {} : { pickupDiscountPoisha }),
        })
        .expect(201);
      return res.body.id as string;
    };

    defaultId = await make('Follows the shop');
    ownAmountId = await make('Own amount', 12000);
    excludedId = await make('Excluded', 0);
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  it('exposes the shop default and each product\'s resolved amount', async () => {
    const res = await request(app.getHttpServer())
      .get('/public/shops/pickup-shop')
      .expect(200);

    expect(res.body.shop.pickupDiscountPoisha).toBe(5000);
    const byName = new Map<string, number>(
      res.body.products.map((p: { name: string; pickupDiscountPoisha: number }) => [
        p.name,
        p.pickupDiscountPoisha,
      ]),
    );
    expect(byName.get('Follows the shop')).toBe(5000); // inherits
    expect(byName.get('Own amount')).toBe(12000); // overrides
    expect(byName.get('Excluded')).toBe(0); // opted out
  });

  it('applies the shop default to a storefront pickup order', async () => {
    const res = await request(app.getHttpServer())
      .post('/public/shops/pickup-shop/orders')
      .send({
        productId: defaultId,
        qty: 2,
        buyerName: 'Rahim',
        buyerPhone: '01911111111',
        channel: 'pickup',
      })
      .expect(201);

    expect(res.body.subtotalPoisha).toBe(100000 * 2 - 5000 * 2);
  });

  it('lets a product set its own amount, and opt out entirely', async () => {
    const own = await request(app.getHttpServer())
      .post('/public/shops/pickup-shop/orders')
      .send({
        productId: ownAmountId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01911111111',
        channel: 'pickup',
      })
      .expect(201);
    expect(own.body.subtotalPoisha).toBe(100000 - 12000);

    const none = await request(app.getHttpServer())
      .post('/public/shops/pickup-shop/orders')
      .send({
        productId: excludedId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01911111111',
        channel: 'pickup',
      })
      .expect(201);
    expect(none.body.subtotalPoisha).toBe(100000);
  });

  it('gives nothing away on a courier order', async () => {
    const res = await request(app.getHttpServer())
      .post('/public/shops/pickup-shop/orders')
      .send({
        productId: defaultId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01911111111',
        channel: 'courier',
        area: 'inside',
        address: 'GEC Circle, Chattogram',
      })
      .expect(201);

    expect(res.body.subtotalPoisha).toBe(100000);
  });

  it('applies the same discount to an order the seller types in', async () => {
    const pickup = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Karim',
        buyerPhone: '01922222222',
        channel: 'pickup',
        items: [
          { productId: defaultId, qty: 2 },
          { productId: excludedId, qty: 1 },
        ],
      })
      .expect(201);

    // Two units inherit ৳50 each; the excluded product contributes nothing.
    expect(pickup.body.subtotalPoisha).toBe(100000 * 3 - 5000 * 2);
    expect(pickup.body.codDuePoisha).toBe(100000 * 3 - 5000 * 2);

    const courier = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Karim',
        buyerPhone: '01922222222',
        channel: 'courier',
        items: [{ productId: defaultId, qty: 2 }],
      })
      .expect(201);

    expect(courier.body.subtotalPoisha).toBe(100000 * 2);
  });

  it('clearing a product override falls back to the shop default', async () => {
    await request(app.getHttpServer())
      .patch(`/products/${ownAmountId}`)
      .set(auth())
      .send({ pickupDiscountPoisha: null })
      .expect(200);

    const res = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Karim',
        buyerPhone: '01922222222',
        channel: 'pickup',
        items: [{ productId: ownAmountId, qty: 1 }],
      })
      .expect(201);

    expect(res.body.subtotalPoisha).toBe(100000 - 5000);
  });

  it('reports revenue net of the pickup discount, chart matching the tiles', async () => {
    const res = await request(app.getHttpServer())
      .get('/analytics/summary')
      .set(auth())
      .expect(200);

    // The three manual sales above: (2×৳1000 − 2×৳50) + 2×৳1000 + (৳1000 − ৳50).
    const expected = 290000 + 200000 + 95000;
    expect(res.body.tiles.todayPoisha).toBe(expected);
    // The weekly chart must agree with the tiles — same discounts, same total.
    const thisWeek = res.body.weeks[res.body.weeks.length - 1];
    expect(thisWeek.newPoisha + thisWeek.usedPoisha).toBe(expected);
  });

  it('rejects a negative shop discount', async () => {
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ pickupDiscountPoisha: -100 })
      .expect(400);
  });
});
