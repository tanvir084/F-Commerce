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
import { PublicModule } from './public.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

const day = 24 * 60 * 60 * 1000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();

/**
 * Buyer order requests from the storefront. NOTE: the public endpoint is
 * rate-limited to 5 requests/min per shop+IP, so the main shop gets exactly
 * five POSTs here (the sixth asserts the 429); edge cases use a second shop.
 */
describe('public order requests (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let slug: string;
  let routerId: string;
  let ssdId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const orderUrl = (s: string) => `/public/shops/${s}/orders`;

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
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'buyer-orders@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Buyer Order Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const me = await request(app.getHttpServer()).get('/shops/me').set(auth());
    slug = me.body.slug;

    await request(app.getHttpServer()).patch('/shops/me').set(auth()).send({
      courierFees: { insideDhakaPoisha: 8000, outsideDhakaPoisha: 15000 },
    });

    const router = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'Archer C6',
        category: 'router',
        condition: 'new',
        pricePoisha: 289900,
        stock: 5,
        pickupDiscountPoisha: 5000,
      });
    routerId = router.body.id;

    const ssd = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Samsung 980', category: 'ssd', condition: 'pre-owned', pricePoisha: 380000, stock: 3 });
    ssdId = ssd.body.id;

    // 10% off SSDs — the buyer's request must snapshot the sale price.
    await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({ name: 'ssd sale', type: 'percent', value: 10, categories: ['ssd'], startsAt: iso(-1), endsAt: iso(5) });
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  const stockOf = async (id: string) => {
    const res = await request(app.getHttpServer()).get(`/products/${id}`).set(auth());
    return res.body.stock as number;
  };

  let courierOrderId: string;
  let pickupOrderId: string;

  it('rejects a non-BD phone number', async () => {
    await request(app.getHttpServer())
      .post(orderUrl(slug))
      .send({ productId: routerId, qty: 1, buyerName: 'Rahim', buyerPhone: '12345', channel: 'pickup' })
      .expect(400);
  });

  it('requires an address for courier delivery', async () => {
    await request(app.getHttpServer())
      .post(orderUrl(slug))
      .send({ productId: routerId, qty: 1, buyerName: 'Rahim', buyerPhone: '01911111111', channel: 'courier', area: 'inside' })
      .expect(400);
  });

  it('rejects a qty above available stock', async () => {
    const res = await request(app.getHttpServer())
      .post(orderUrl(slug))
      .send({ productId: routerId, qty: 10, buyerName: 'Rahim', buyerPhone: '01911111111', channel: 'pickup' })
      .expect(400);
    expect(res.body.message).toContain('Not enough stock');
  });

  it('creates a pickup request: pickup discount applied, no courier fee, stock untouched', async () => {
    const res = await request(app.getHttpServer())
      .post(orderUrl(slug))
      .send({ productId: routerId, qty: 2, buyerName: 'Rahim', buyerPhone: '01911111111', channel: 'pickup' })
      .expect(201);

    pickupOrderId = res.body.orderId;
    expect(res.body.status).toBe('requested');
    expect(res.body.subtotalPoisha).toBe(289900 * 2 - 5000 * 2);
    expect(res.body.courierPoisha).toBe(0);
    expect(res.body.codDuePoisha).toBe(289900 * 2 - 5000 * 2);
    expect(res.body.shop.contactPhone).toBe('01700000000');

    expect(await stockOf(routerId)).toBe(5); // untouched until confirmed
  });

  it('creates a courier request snapshotting the sale price + outside-Dhaka fee', async () => {
    const res = await request(app.getHttpServer())
      .post(orderUrl(slug))
      .send({
        productId: ssdId,
        qty: 1,
        buyerName: 'Karim',
        buyerPhone: '01922222222',
        channel: 'courier',
        area: 'outside',
        address: 'Agrabad, Chattogram',
      })
      .expect(201);

    courierOrderId = res.body.orderId;
    expect(res.body.subtotalPoisha).toBe(342000); // 380000 - 10%
    expect(res.body.courierPoisha).toBe(15000);
    expect(res.body.codDuePoisha).toBe(342000 + 15000);
    expect(await stockOf(ssdId)).toBe(3);
  });

  it('rate-limits the sixth request in a minute', async () => {
    await request(app.getHttpServer())
      .post(orderUrl(slug))
      .send({ productId: routerId, qty: 1, buyerName: 'Spam', buyerPhone: '01933333333', channel: 'pickup' })
      .expect(429);
  });

  it('requested orders are not sales and appear with a storefront source', async () => {
    const summary = await request(app.getHttpServer())
      .get('/analytics/summary')
      .set(auth())
      .expect(200);
    expect(summary.body.tiles.todayOrders).toBe(0);
    expect(summary.body.tiles.todayPoisha).toBe(0);

    const list = await request(app.getHttpServer())
      .get('/orders?status=requested')
      .set(auth())
      .expect(200);
    expect(list.body).toHaveLength(2);
    expect(list.body[0].source).toBe('storefront');
  });

  it('blocks non-confirm transitions on a request', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/orders/${courierOrderId}`)
      .set(auth())
      .send({ status: 'shipped' })
      .expect(400);
    expect(res.body.message).toContain('Confirm or reject');
  });

  it('confirming a request decrements stock and counts it as a sale', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/orders/${courierOrderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);
    expect(res.body.status).toBe('pending');
    expect(await stockOf(ssdId)).toBe(2);

    const summary = await request(app.getHttpServer())
      .get('/analytics/summary')
      .set(auth())
      .expect(200);
    expect(summary.body.tiles.todayOrders).toBe(1);
    expect(summary.body.tiles.todayPoisha).toBe(342000);
  });

  it('cancelling a confirmed order restores stock', async () => {
    await request(app.getHttpServer())
      .patch(`/orders/${courierOrderId}`)
      .set(auth())
      .send({ status: 'cancelled' })
      .expect(200);
    expect(await stockOf(ssdId)).toBe(3);
  });

  it('rejecting an unconfirmed request does NOT restore stock (it never left)', async () => {
    await request(app.getHttpServer())
      .patch(`/orders/${pickupOrderId}`)
      .set(auth())
      .send({ status: 'cancelled' })
      .expect(200);
    expect(await stockOf(routerId)).toBe(5); // unchanged — never decremented
  });

  it('stock-out products cannot be requested (second shop, own rate budget)', async () => {
    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'buyer-orders-2@example.com',
      password: 'password123',
      shopNameBn: 'অন্য দোকান',
      shopNameEn: 'Other Buyer Shop',
      contactPhone: '01800000000',
    });
    const auth2 = { Authorization: `Bearer ${signup.body.token}` };
    const me2 = await request(app.getHttpServer()).get('/shops/me').set(auth2);

    const soldOut = await request(app.getHttpServer())
      .post('/products')
      .set(auth2)
      .send({ name: 'Mi Router 4C', category: 'router', condition: 'new', pricePoisha: 130000, stock: 0 });

    const res = await request(app.getHttpServer())
      .post(orderUrl(me2.body.slug))
      .send({ productId: soldOut.body.id, qty: 1, buyerName: 'X', buyerPhone: '01944444444', channel: 'pickup' })
      .expect(400);
    expect(res.body.message).toContain('Stock out');

    // qty capped at 20 by the DTO
    await request(app.getHttpServer())
      .post(orderUrl(me2.body.slug))
      .send({ productId: soldOut.body.id, qty: 21, buyerName: 'X', buyerPhone: '01944444444', channel: 'pickup' })
      .expect(400);
  });
});
