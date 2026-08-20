import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicModule } from '../public/public.module';
import { ShopModule } from '../shop/shop.module';
import { SanitizeMiddleware } from './security/sanitize.middleware';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
// Small limits so the abuse paths are testable in a few requests. Throttling
// is per route + IP, so one noisy route never starves the others.
process.env.RATE_LIMIT_MAX = '5';
process.env.LOGIN_MAX_ATTEMPTS = '3';

describe('security (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let slug: string;
  let productId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        ThrottlerModule.forRoot({
          throttlers: [{ name: 'default', ttl: 60_000, limit: 5 }],
        }),
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        ShopModule,
        OrdersModule,
        PublicModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();

    app = moduleRef.createNestApplication();
    const sanitize = new SanitizeMiddleware();
    app.use((req: never, res: never, next: never) => sanitize.use(req, res, next));
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'security@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Security Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const me = await request(app.getHttpServer()).get('/shops/me').set(auth());
    slug = me.body.slug;

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 289900, stock: 20 });
    productId = product.body.id;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  describe('rate limiting', () => {
    it('returns 429 once a route is hammered past the limit', async () => {
      const codes: number[] = [];
      for (let i = 0; i < 7; i++) {
        const res = await request(app.getHttpServer()).get('/orders').set(auth());
        codes.push(res.status);
      }
      expect(codes.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
      expect(codes[5]).toBe(429);
      expect(codes[6]).toBe(429);
    });

    it('limits are per route — a throttled route does not block others', async () => {
      await request(app.getHttpServer()).get('/products').set(auth()).expect(200);
    });
  });

  describe('brute-force protection', () => {
    it('locks out repeated failed logins, then reports a wait time', async () => {
      const attempt = (password: string) =>
        request(app.getHttpServer())
          .post('/auth/login')
          .send({ email: 'security@example.com', password });

      await attempt('wrong-1').expect(401);
      await attempt('wrong-2').expect(401);
      await attempt('wrong-3').expect(401);

      // Even the CORRECT password is refused during the cooldown.
      const locked = await attempt('password123').expect(429);
      expect(locked.body.message).toMatch(/Too many failed attempts/);
    });
  });

  describe('input sanitization', () => {
    it('never lets a Mongo operator object authenticate', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: { $ne: null }, password: { $ne: null } });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.token).toBeUndefined();
    });

    it('drops operator keys from request bodies', async () => {
      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth())
        .send({
          name: 'Sanitized',
          category: 'router',
          condition: 'new',
          pricePoisha: 1000,
          stock: 1,
          $set: { stock: 9999 },
          'nested.path': 'x',
        })
        .expect(201);
      expect(res.body.stock).toBe(1);
    });
  });

  describe('buyer blocklist', () => {
    const phone = '01911111111';
    const placeOrder = () =>
      request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders`)
        .send({
          productId,
          qty: 1,
          buyerName: 'Repeat Faker',
          buyerPhone: phone,
          channel: 'pickup',
        });

    it('blocks, refuses new orders neutrally, then unblocks', async () => {
      await placeOrder().expect(201);

      const blocked = await request(app.getHttpServer())
        .post('/blocklist')
        .set(auth())
        .send({ phone: '+880 1911-111111', reason: 'Repeated fake orders' })
        .expect(201);
      expect(blocked.body.phone).toBe(phone); // normalized on the way in
      expect(blocked.body.buyerName).toBe('Repeat Faker'); // pulled from history

      const refused = await placeOrder().expect(403);
      expect(refused.body.message).toContain('call the shop');

      const list = await request(app.getHttpServer())
        .get('/blocklist')
        .set(auth())
        .expect(200);
      expect(list.body).toHaveLength(1);

      await request(app.getHttpServer())
        .delete(`/blocklist/${blocked.body.id}`)
        .set(auth())
        .expect(200);

      await placeOrder().expect(201);
    });

    it('rejects an invalid phone and stays tenant-scoped', async () => {
      await request(app.getHttpServer())
        .post('/blocklist')
        .set(auth())
        .send({ phone: 'not-a-number' })
        .expect(400);

      const other = await request(app.getHttpServer()).post('/auth/signup').send({
        email: 'security-other@example.com',
        password: 'password123',
        shopNameBn: 'অন্য',
        shopNameEn: 'Other Security Shop',
        contactPhone: '01800000000',
      });
      const list = await request(app.getHttpServer())
        .get('/blocklist')
        .set({ Authorization: `Bearer ${other.body.token}` })
        .expect(200);
      expect(list.body).toHaveLength(0);
    });
  });

  describe('auth guards', () => {
    it('rejects missing and malformed tokens', async () => {
      await request(app.getHttpServer()).get('/blocklist').expect(401);
      await request(app.getHttpServer())
        .get('/blocklist')
        .set({ Authorization: 'Bearer not-a-jwt' })
        .expect(401);
    });
  });
});
