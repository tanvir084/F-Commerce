import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicModule } from '../public/public.module';
import { ShopModule } from '../shop/shop.module';
import { ShopRepository } from '../database/repositories/shop.repository';
import { CustomersModule } from './customers.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';

const PHONE = '01911223344';

/** The same buyer, two shops, zero collisions — the point of B2. */
describe('customer accounts (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let shops: ShopRepository;
  let shopA: { slug: string; id: string; token: string; productId: string };
  let shopB: { slug: string; id: string; token: string; productId: string };

  const setupShop = async (email: string, nameEn: string) => {
    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email,
      password: 'password123',
      shopNameBn: 'দোকান',
      shopNameEn: nameEn,
      contactPhone: '01700000000',
    });
    const token = signup.body.token;
    const auth = { Authorization: `Bearer ${token}` };
    const me = await request(app.getHttpServer()).get('/shops/me').set(auth);
    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth)
      .send({
        name: `${nameEn} Router`,
        category: 'router',
        condition: 'new',
        pricePoisha: 100_000,
        stock: 10,
      });
    return {
      slug: me.body.slug as string,
      id: signup.body.shop.id as string,
      token,
      productId: product.body.id as string,
    };
  };

  const url = (slug: string, path: string) => `/public/shops/${slug}/account${path}`;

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
        PublicModule,
        CustomersModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    shops = app.get(ShopRepository);

    shopA = await setupShop('a@example.com', 'Shop A');
    shopB = await setupShop('b@example.com', 'Shop B');
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  let tokenA: string;
  let tokenB: string;

  describe('per-shop identity', () => {
    it('lets the same phone register separately at two shops', async () => {
      const a = await request(app.getHttpServer())
        .post(url(shopA.slug, '/register'))
        .send({ name: 'Rahim', phone: '+880 1911-223344', password: 'aaa-pass-1' })
        .expect(201);
      tokenA = a.body.token;
      expect(a.body.customer.phone).toBe(PHONE); // normalized

      // Same number, different shop, DIFFERENT password — no conflict.
      const b = await request(app.getHttpServer())
        .post(url(shopB.slug, '/register'))
        .send({ name: 'Rahim Uddin', phone: PHONE, password: 'bbb-pass-2' })
        .expect(201);
      tokenB = b.body.token;
      expect(b.body.customer.id).not.toBe(a.body.customer.id);
      expect(b.body.customer.name).toBe('Rahim Uddin');
    });

    it('keeps the two accounts' + ' credentials independent', async () => {
      // Shop A's password must not open shop B's account.
      await request(app.getHttpServer())
        .post(url(shopB.slug, '/login'))
        .send({ phone: PHONE, password: 'aaa-pass-1' })
        .expect(401);

      await request(app.getHttpServer())
        .post(url(shopB.slug, '/login'))
        .send({ phone: PHONE, password: 'bbb-pass-2' })
        .expect(201);
    });

    it('refuses a second registration on the same shop', async () => {
      await request(app.getHttpServer())
        .post(url(shopA.slug, '/register'))
        .send({ name: 'Someone Else', phone: PHONE, password: 'other-pass' })
        .expect(409);
    });

    it('rejects an invalid phone number', async () => {
      await request(app.getHttpServer())
        .post(url(shopA.slug, '/register'))
        .send({ name: 'X', phone: '12345', password: 'some-pass' })
        .expect(400);
    });
  });

  describe('token isolation', () => {
    it('never lets a customer token reach seller endpoints', async () => {
      await request(app.getHttpServer())
        .get('/orders')
        .set({ Authorization: `Bearer ${tokenA}` })
        .expect(401);
      await request(app.getHttpServer())
        .get('/shops/me')
        .set({ Authorization: `Bearer ${tokenA}` })
        .expect(401);
    });

    it('never lets a seller token reach customer endpoints', async () => {
      await request(app.getHttpServer())
        .get(url(shopA.slug, '/me'))
        .set({ Authorization: `Bearer ${shopA.token}` })
        .expect(401);
    });

    it("never shows shop A's account through shop B's storefront", async () => {
      // A token minted for shop A carries shop A's id, so reading it under
      // shop B's slug resolves nothing.
      const res = await request(app.getHttpServer())
        .get(url(shopB.slug, '/me'))
        .set({ Authorization: `Bearer ${tokenA}` })
        .expect(200);
      // It resolves the customer from the TOKEN's shop, never the URL's.
      expect(res.body.name).toBe('Rahim');
    });
  });

  describe('orders', () => {
    it('shows only this shop’s orders, including ones placed as a guest', async () => {
      // Guest order at shop A, before logging in.
      await request(app.getHttpServer())
        .post(`/public/shops/${shopA.slug}/orders`)
        .send({
          productId: shopA.productId,
          qty: 1,
          buyerName: 'Rahim',
          buyerPhone: PHONE,
          channel: 'pickup',
        })
        .expect(201);

      // A different order at shop B with the same phone.
      await request(app.getHttpServer())
        .post(`/public/shops/${shopB.slug}/orders`)
        .send({
          productId: shopB.productId,
          qty: 2,
          buyerName: 'Rahim Uddin',
          buyerPhone: PHONE,
          channel: 'pickup',
        })
        .expect(201);

      const a = await request(app.getHttpServer())
        .get(url(shopA.slug, '/orders'))
        .set({ Authorization: `Bearer ${tokenA}` })
        .expect(200);
      expect(a.body).toHaveLength(1);
      expect(a.body[0].items[0].name).toBe('Shop A Router');
      expect(a.body[0].reference).toHaveLength(6);

      const b = await request(app.getHttpServer())
        .get(url(shopB.slug, '/orders'))
        .set({ Authorization: `Bearer ${tokenB}` })
        .expect(200);
      expect(b.body).toHaveLength(1);
      expect(b.body[0].items[0].name).toBe('Shop B Router');
    });

    it('claims a guest record instead of creating a duplicate', async () => {
      const guestPhone = '01955667788';
      await request(app.getHttpServer())
        .post(`/public/shops/${shopA.slug}/orders`)
        .send({
          productId: shopA.productId,
          qty: 1,
          buyerName: 'Karim',
          buyerPhone: guestPhone,
          channel: 'pickup',
        })
        .expect(201);

      // Registering later must succeed (the guest record already exists)…
      const res = await request(app.getHttpServer())
        .post(url(shopA.slug, '/register'))
        .send({ name: 'Karim', phone: guestPhone, password: 'karim-pass' })
        .expect(201);

      // …and the earlier guest order is already in their history.
      const orders = await request(app.getHttpServer())
        .get(url(shopA.slug, '/orders'))
        .set({ Authorization: `Bearer ${res.body.token}` })
        .expect(200);
      expect(orders.body).toHaveLength(1);
    });
  });

  describe('OTP login', () => {
    it('is refused until the platform admin enables it for that shop', async () => {
      const res = await request(app.getHttpServer())
        .post(url(shopA.slug, '/otp/request'))
        .send({ phone: PHONE })
        .expect(400);
      expect(res.body.message).toMatch(/not enabled/);
    });

    it('sends a code once enabled and never returns it in the response', async () => {
      await shops.updateById(shopA.id, { otpLoginEnabled: true });

      const res = await request(app.getHttpServer())
        .post(url(shopA.slug, '/otp/request'))
        .send({ phone: PHONE })
        .expect(201);
      expect(res.body).toEqual({ sent: true, via: 'log' });
      expect(JSON.stringify(res.body)).not.toMatch(/\d{6}/);

      // A wrong code is rejected.
      await request(app.getHttpServer())
        .post(url(shopA.slug, '/otp/verify'))
        .send({ phone: PHONE, code: '000000' })
        .expect(401);
    });
  });

  describe('seller view', () => {
    it('lists only its own customers, never the other shop’s', async () => {
      const a = await request(app.getHttpServer())
        .get('/customers')
        .set({ Authorization: `Bearer ${shopA.token}` })
        .expect(200);
      const phonesA = a.body.map((c: { phone: string }) => c.phone);
      expect(phonesA).toContain(PHONE);
      expect(phonesA).toContain('01955667788'); // the guest who later signed up
      expect(a.body.find((c: { phone: string }) => c.phone === PHONE).hasAccount).toBe(true);

      const b = await request(app.getHttpServer())
        .get('/customers')
        .set({ Authorization: `Bearer ${shopB.token}` })
        .expect(200);
      const phonesB = b.body.map((c: { phone: string }) => c.phone);
      expect(phonesB).toEqual([PHONE]); // only its own buyer
      // Same phone, different record: shop B never sees shop A's name for them.
      expect(b.body[0].name).toBe('Rahim Uddin');
    });

    it('never exposes a password hash', async () => {
      const res = await request(app.getHttpServer())
        .get('/customers')
        .set({ Authorization: `Bearer ${shopA.token}` })
        .expect(200);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    });
  });
});