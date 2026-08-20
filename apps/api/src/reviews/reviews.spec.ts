import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { CouponsModule } from '../coupons/coupons.module';
import { CustomersModule } from '../customers/customers.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicModule } from '../public/public.module';
import { ShopModule } from '../shop/shop.module';
import { ReviewsModule } from './reviews.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
process.env.PUBLIC_ORDER_RATE_LIMIT = '50';
process.env.PUBLIC_REVIEW_RATE_LIMIT = '50';

const BUYER = '01911111111';
const STRANGER = '01922222222';

describe('verified reviews & profit (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let slug: string;
  let productId: string;
  let otherId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const reviewUrl = (id = productId) =>
    `/public/shops/${slug}/products/${id}/reviews`;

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
        ReviewsModule,
        AnalyticsModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'reviews@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Review Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    const me = await request(app.getHttpServer()).get('/shops/me').set(auth());
    slug = me.body.slug;

    // Sold at 1000 tk, bought at 700 tk → 300 tk profit, 30% margin.
    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'Archer C6',
        category: 'router',
        condition: 'new',
        pricePoisha: 100_000,
        buyPricePoisha: 70_000,
        stock: 50,
      });
    productId = product.body.id;
    expect(product.body.buyPricePoisha).toBe(70_000);

    // A second product with NO cost recorded.
    const other = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Mystery SSD', category: 'ssd', condition: 'new', pricePoisha: 200_000, stock: 50 });
    otherId = other.body.id;

    // The buyer orders the router; the stranger orders nothing.
    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({
        productId,
        qty: 2,
        buyerName: 'Rahim',
        buyerPhone: BUYER,
        channel: 'pickup',
      })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  describe('who may review', () => {
    it('refuses a phone that never ordered this product', async () => {
      const res = await request(app.getHttpServer())
        .post(reviewUrl())
        .send({ phone: STRANGER, rating: 5, text: 'Fake praise' })
        .expect(400);
      expect(res.body.message).toMatch(/Only buyers who ordered/);
    });

    it('refuses a buyer reviewing a DIFFERENT product they never bought', async () => {
      await request(app.getHttpServer())
        .post(reviewUrl(otherId))
        .send({ phone: BUYER, rating: 5 })
        .expect(400);
    });

    it('refuses an order that was cancelled', async () => {
      const orders = await request(app.getHttpServer()).get('/orders').set(auth());
      const target = orders.body.find(
        (o: { buyerPhone: string }) => o.buyerPhone === BUYER,
      );
      await request(app.getHttpServer())
        .patch(`/orders/${target.id}`)
        .set(auth())
        .send({ status: 'cancelled' })
        .expect(200);

      await request(app.getHttpServer())
        .post(reviewUrl())
        .send({ phone: BUYER, rating: 5 })
        .expect(400);

      // Order again so the remaining tests have a valid purchase.
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders`)
        .send({
          productId,
          qty: 2,
          buyerName: 'Rahim',
          buyerPhone: BUYER,
          channel: 'pickup',
        })
        .expect(201);
      const fresh = await request(app.getHttpServer())
        .get('/orders?status=requested')
        .set(auth());
      const freshId = fresh.body[0].id;
      // A storefront request must be confirmed before it can be delivered.
      await request(app.getHttpServer())
        .patch(`/orders/${freshId}`)
        .set(auth())
        .send({ status: 'pending' })
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/orders/${freshId}`)
        .set(auth())
        .send({ status: 'delivered' })
        .expect(200);
    });

    it('accepts a real buyer, masks their number, and rejects a second review', async () => {
      const res = await request(app.getHttpServer())
        .post(reviewUrl())
        .send({ phone: BUYER, rating: 5, text: 'ভালো router, দ্রুত delivery' })
        .expect(201);
      expect(res.body.rating).toBe(5);
      expect(res.body.buyerName).toBe('Rahim');
      expect(res.body.phoneMasked).toBe('01911***11');
      expect(JSON.stringify(res.body)).not.toContain(BUYER);

      await request(app.getHttpServer())
        .post(reviewUrl())
        .send({ phone: BUYER, rating: 1 })
        .expect(409);
    });

    it('rejects an out-of-range rating', async () => {
      await request(app.getHttpServer())
        .post(reviewUrl())
        .send({ phone: BUYER, rating: 6 })
        .expect(400);
    });
  });

  describe('display', () => {
    it('publishes the review and the average on the storefront', async () => {
      const list = await request(app.getHttpServer()).get(reviewUrl()).expect(200);
      expect(list.body).toMatchObject({ average: 5, count: 1 });

      const page = await request(app.getHttpServer())
        .get(`/public/shops/${slug}`)
        .expect(200);
      const product = page.body.products.find(
        (p: { id: string }) => p.id === productId,
      );
      expect(product.rating).toMatchObject({ average: 5, count: 1 });
    });

    it('lets the seller hide a review but not invent one', async () => {
      const all = await request(app.getHttpServer())
        .get('/reviews')
        .set(auth())
        .expect(200);
      const id = all.body[0].id;

      await request(app.getHttpServer())
        .patch(`/reviews/${id}`)
        .set(auth())
        .send({ hidden: true })
        .expect(200);

      const hidden = await request(app.getHttpServer()).get(reviewUrl()).expect(200);
      expect(hidden.body.count).toBe(0);
      expect(hidden.body.average).toBeNull();

      // Restoring it brings the rating back — nothing was destroyed.
      await request(app.getHttpServer())
        .patch(`/reviews/${id}`)
        .set(auth())
        .send({ hidden: false })
        .expect(200);
      const back = await request(app.getHttpServer()).get(reviewUrl()).expect(200);
      expect(back.body.count).toBe(1);
    });
  });

  describe('profit reporting', () => {
    it('reports profit only where a buy price is recorded', async () => {
      // The delivered order: 2 × 1000 sold, 2 × 700 cost.
      const res = await request(app.getHttpServer())
        .get('/analytics/summary')
        .set(auth())
        .expect(200);

      expect(res.body.profit.month).toMatchObject({
        revenuePoisha: 200_000,
        coveredPoisha: 200_000,
        costPoisha: 140_000,
        profitPoisha: 60_000,
        marginPercent: 30,
        coveragePercent: 100,
      });

      const router = res.body.bestSellers.find(
        (b: { name: string }) => b.name === 'Archer C6',
      );
      expect(router).toMatchObject({ profitPoisha: 60_000, marginPercent: 30 });
      expect(res.body.mostProfitable[0].name).toBe('Archer C6');
    });

    it('never counts an unpriced item as pure profit', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders`)
        .send({
          productId: otherId,
          qty: 1,
          buyerName: 'Karim',
          buyerPhone: '01933333333',
          channel: 'pickup',
        })
        .expect(201);
      const requested = await request(app.getHttpServer())
        .get('/orders?status=requested')
        .set(auth());
      const id = requested.body[0].id;
      await request(app.getHttpServer())
        .patch(`/orders/${id}`)
        .set(auth())
        .send({ status: 'pending' })
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/orders/${id}`)
        .set(auth())
        .send({ status: 'delivered' })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get('/analytics/summary')
        .set(auth())
        .expect(200);

      // Revenue grew by 2000 tk, but profit did NOT — the cost is unknown.
      expect(res.body.profit.month.revenuePoisha).toBe(400_000);
      expect(res.body.profit.month.coveredPoisha).toBe(200_000);
      expect(res.body.profit.month.profitPoisha).toBe(60_000);
      expect(res.body.profit.month.coveragePercent).toBe(50);

      const mystery = res.body.bestSellers.find(
        (b: { name: string }) => b.name === 'Mystery SSD',
      );
      expect(mystery.profitPoisha).toBeNull();
      expect(res.body.mostProfitable.map((p: { name: string }) => p.name)).not.toContain(
        'Mystery SSD',
      );
    });
  });
});
