import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { CustomersModule } from '../customers/customers.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicModule } from '../public/public.module';
import { ShopModule } from '../shop/shop.module';
import { CouponsModule } from './coupons.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
// This suite places more orders in a minute than a real buyer ever would.
process.env.PUBLIC_ORDER_RATE_LIMIT = '50';

const day = 86_400_000;
const iso = (offset: number) => new Date(Date.now() + offset * day).toISOString();

describe('coupons & restock requests (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let slug: string;
  let routerId: string;
  let ssdId: string;
  let soldOutId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  const order = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({ qty: 1, buyerName: 'Rahim', channel: 'pickup', ...body });

  const preview = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post(`/public/shops/${slug}/coupons/preview`)
      .send({ qty: 1, ...body });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        ShopModule,
        OrdersModule,
        CustomersModule,
        CouponsModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'coupons@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Coupon Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    const me = await request(app.getHttpServer()).get('/shops/me').set(auth());
    slug = me.body.slug;

    const make = async (name: string, category: string, price: number, stock: number) => {
      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth())
        .send({ name, category, condition: 'new', pricePoisha: price, stock });
      return res.body.id as string;
    };
    routerId = await make('Archer C6', 'router', 100_000, 50);
    ssdId = await make('Samsung 980', 'ssd', 500_000, 50);
    soldOutId = await make('Mi Router 4C', 'router', 130_000, 0);
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  describe('management', () => {
    it('creates a coupon and normalizes the code', async () => {
      const res = await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({
          code: 'eid-10',
          type: 'percent',
          value: 10,
          startsAt: iso(-1),
          endsAt: iso(7),
          usageLimit: 2,
          usageLimitPerPhone: 1,
        })
        .expect(201);
      expect(res.body.code).toBe('EID-10');
      expect(res.body.running).toBe(true);
    });

    it('refuses a duplicate code and an over-90% discount', async () => {
      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({ code: 'EID-10', type: 'flat', value: 100, startsAt: iso(-1), endsAt: iso(1) })
        .expect(400);

      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({ code: 'TOO-MUCH', type: 'percent', value: 95, startsAt: iso(-1), endsAt: iso(1) })
        .expect(400);

      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({ code: 'BAD DATES', type: 'percent', value: 5, startsAt: iso(1), endsAt: iso(-1) })
        .expect(400);
    });

    it('scopes a coupon to one category', async () => {
      await request(app.getHttpServer())
        .post('/coupons')
        .set(auth())
        .send({
          code: 'SSD-ONLY',
          type: 'flat',
          value: 20_000,
          categories: ['SSD'],
          startsAt: iso(-1),
          endsAt: iso(7),
          usageLimitPerPhone: 0,
        })
        .expect(201);
    });
  });

  describe('checkout preview', () => {
    it('quotes the discount without consuming a use', async () => {
      const res = await preview({ code: 'eid-10', productId: routerId }).expect(201);
      expect(res.body).toEqual({
        valid: true,
        code: 'EID-10',
        discountPoisha: 10_000,
        subtotalAfterPoisha: 90_000,
      });

      const list = await request(app.getHttpServer()).get('/coupons').set(auth());
      expect(list.body.find((c: { code: string }) => c.code === 'EID-10').usedCount).toBe(0);
    });

    it('explains why a code does not apply', async () => {
      const wrongProduct = await preview({ code: 'SSD-ONLY', productId: routerId }).expect(201);
      expect(wrongProduct.body).toEqual({
        valid: false,
        message: expect.stringContaining('does not apply'),
      });

      const unknown = await preview({ code: 'NOPE', productId: routerId }).expect(201);
      expect(unknown.body.valid).toBe(false);
    });
  });

  describe('redemption', () => {
    it('applies the discount to the order and counts one use', async () => {
      const res = await order({
        productId: routerId,
        buyerPhone: '01911111111',
        couponCode: 'EID-10',
      }).expect(201);

      expect(res.body.couponCode).toBe('EID-10');
      expect(res.body.couponDiscountPoisha).toBe(10_000);
      expect(res.body.subtotalPoisha).toBe(90_000);
      expect(res.body.codDuePoisha).toBe(90_000);

      const list = await request(app.getHttpServer()).get('/coupons').set(auth());
      expect(list.body.find((c: { code: string }) => c.code === 'EID-10').usedCount).toBe(1);
    });

    it('blocks the same buyer from using it twice', async () => {
      const res = await order({
        productId: routerId,
        buyerPhone: '01911111111',
        couponCode: 'EID-10',
      }).expect(400);
      expect(res.body.message).toMatch(/already used/);
    });

    it('stops at the total usage limit', async () => {
      await order({
        productId: routerId,
        buyerPhone: '01922222222',
        couponCode: 'EID-10',
      }).expect(201); // second and final use

      const res = await order({
        productId: routerId,
        buyerPhone: '01933333333',
        couponCode: 'EID-10',
      }).expect(400);
      expect(res.body.message).toMatch(/fully used/);
    });

    it('does not consume a use when the order itself fails', async () => {
      const before = await request(app.getHttpServer()).get('/coupons').set(auth());
      const used = before.body.find((c: { code: string }) => c.code === 'SSD-ONLY').usedCount;

      // Out-of-stock product → the order throws after the coupon was claimed.
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders`)
        .send({
          productId: soldOutId,
          qty: 1,
          buyerName: 'X',
          buyerPhone: '01944444444',
          channel: 'pickup',
          couponCode: 'SSD-ONLY',
        })
        .expect(400);

      const after = await request(app.getHttpServer()).get('/coupons').set(auth());
      expect(after.body.find((c: { code: string }) => c.code === 'SSD-ONLY').usedCount).toBe(used);
    });

    it('applies a flat coupon on its own category', async () => {
      const res = await order({
        productId: ssdId,
        buyerPhone: '01955555555',
        couponCode: 'SSD-ONLY',
      }).expect(201);
      expect(res.body.subtotalPoisha).toBe(480_000);
    });
  });

  describe('restock requests', () => {
    it('records interest in an out-of-stock product', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/products/${soldOutId}/notify-me`)
        .send({ phone: '01966666666', name: 'Karim' })
        .expect(201);

      // Asking twice is still one request.
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/products/${soldOutId}/notify-me`)
        .send({ phone: '01966666666' })
        .expect(201);

      const list = await request(app.getHttpServer())
        .get('/stock-alerts')
        .set(auth())
        .expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({
        productName: 'Mi Router 4C',
        phone: '01966666666',
        ready: false,
      });
    });

    it('refuses when the product is already in stock', async () => {
      const res = await request(app.getHttpServer())
        .post(`/public/shops/${slug}/products/${routerId}/notify-me`)
        .send({ phone: '01966666666' })
        .expect(400);
      expect(res.body.message).toMatch(/in stock/);
    });

    it('flags the request as ready once the seller restocks', async () => {
      await request(app.getHttpServer())
        .patch(`/products/${soldOutId}`)
        .set(auth())
        .send({ stock: 5 })
        .expect(200);

      const list = await request(app.getHttpServer())
        .get('/stock-alerts')
        .set(auth())
        .expect(200);
      expect(list.body[0].ready).toBe(true);

      await request(app.getHttpServer())
        .post(`/stock-alerts/${list.body[0].id}/notified`)
        .set(auth())
        .expect(201);

      const after = await request(app.getHttpServer())
        .get('/stock-alerts')
        .set(auth())
        .expect(200);
      expect(after.body).toHaveLength(0); // handled, off the list
    });

    it('rejects an invalid phone number', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/products/${soldOutId}/notify-me`)
        .send({ phone: '123' })
        .expect(400);
    });
  });
});
