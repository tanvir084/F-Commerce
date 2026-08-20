import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { ShopRepository } from '../database/repositories/shop.repository';
import { BillingModule } from './billing.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
process.env.SUPER_ADMIN_EMAIL = 'boss@fcommerce.test';

describe('plans, roles & manual billing (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let shops: ShopRepository;
  let sellerToken: string;
  let adminToken: string;
  let shopId: string;

  const seller = () => ({ Authorization: `Bearer ${sellerToken}` });
  const admin = () => ({ Authorization: `Bearer ${adminToken}` });

  const signup = (email: string, shopNameEn: string) =>
    request(app.getHttpServer()).post('/auth/signup').send({
      email,
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn,
      contactPhone: '01700000000',
    });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        BillingModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    shops = app.get(ShopRepository);

    const s = await signup('seller@example.com', 'Plan Shop');
    sellerToken = s.body.token;
    shopId = s.body.shop.id;

    const a = await signup('boss@fcommerce.test', 'Platform HQ');
    adminToken = a.body.token;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  describe('roles', () => {
    it('makes only the configured email a superadmin', async () => {
      const s = await request(app.getHttpServer())
        .get('/auth/me')
        .set(seller())
        .expect(200);
      expect(s.body.role).toBe('owner');

      const a = await request(app.getHttpServer())
        .get('/auth/me')
        .set(admin())
        .expect(200);
      expect(a.body.role).toBe('superadmin');
    });

    it('keeps the admin area closed to ordinary sellers', async () => {
      await request(app.getHttpServer()).get('/admin/shops').set(seller()).expect(403);
      await request(app.getHttpServer()).get('/admin/payments').set(seller()).expect(403);
      await request(app.getHttpServer()).get('/admin/shops').expect(401);

      const res = await request(app.getHttpServer())
        .get('/admin/shops')
        .set(admin())
        .expect(200);
      // Reads across tenants, but the operator's own placeholder shop is
      // internal and never listed as a seller.
      const slugs = res.body.map((s: { slug: string }) => s.slug);
      expect(slugs).toContain('plan-shop');
      expect(slugs).not.toContain('platform-hq');
    });
  });

  describe('plan state', () => {
    it('starts every new shop on a full-featured trial', async () => {
      const res = await request(app.getHttpServer())
        .get('/billing/plan')
        .set(seller())
        .expect(200);
      expect(res.body.plan).toBe('pro');
      expect(res.body.status).toBe('trial');
      expect(res.body.ai.allowed).toBe(true);
      expect(res.body.ai.quota).toBeGreaterThan(0);
      expect(res.body.readOnly).toBe(false);
      expect(res.body.prices.standard).toBeGreaterThan(0);
    });

    it('enforces the Free plan catalogue limit and blocks courier booking', async () => {
      await shops.updateById(shopId, { plan: 'free' });

      const plan = await request(app.getHttpServer())
        .get('/billing/plan')
        .set(seller())
        .expect(200);
      expect(plan.body.ai.allowed).toBe(false);
      expect(plan.body.limits.courierBooking).toBe(false);
      expect(plan.body.limits.maxProducts).toBe(20);

      await shops.updateById(shopId, { plan: 'pro' });
    });

    it('goes read-only once the period has expired', async () => {
      await shops.updateById(shopId, {
        planStatus: 'active',
        planExpiresAt: new Date(Date.now() - 86_400_000),
      });

      const plan = await request(app.getHttpServer())
        .get('/billing/plan')
        .set(seller())
        .expect(200);
      expect(plan.body.status).toBe('expired');
      expect(plan.body.readOnly).toBe(true);
      expect(plan.body.ai.allowed).toBe(false);

      // Even non-AI writes stop: the catalogue is frozen, data is untouched.
      const blocked = await request(app.getHttpServer())
        .post('/products')
        .set(seller())
        .send({ name: 'X', category: 'router', condition: 'new', pricePoisha: 1000, stock: 1 })
        .expect(403);
      expect(blocked.body.message).toMatch(/expired/);

      // Reading still works — the storefront must never go dark.
      await request(app.getHttpServer()).get('/products').set(seller()).expect(200);
    });
  });

  describe('manual payments', () => {
    let paymentId: string;

    it('accepts a submitted trxId but changes nothing until reviewed', async () => {
      const res = await request(app.getHttpServer())
        .post('/billing/payments')
        .set(seller())
        .send({ plan: 'pro', months: 3, method: 'bkash', trxId: 'BKX123', senderPhone: '01711111111' })
        .expect(201);
      paymentId = res.body.id;
      expect(res.body.status).toBe('pending');
      expect(res.body.amountPoisha).toBe(199_900 * 3);

      const plan = await request(app.getHttpServer())
        .get('/billing/plan')
        .set(seller())
        .expect(200);
      expect(plan.body.readOnly).toBe(true); // still expired
    });

    it('rejects a duplicate transaction id and the free plan', async () => {
      await request(app.getHttpServer())
        .post('/billing/payments')
        .set(seller())
        .send({ plan: 'pro', months: 1, method: 'bkash', trxId: 'BKX123' })
        .expect(400);

      await request(app.getHttpServer())
        .post('/billing/payments')
        .set(seller())
        .send({ plan: 'free', months: 1, method: 'bkash', trxId: 'BKX999' })
        .expect(400);
    });

    it('extends the subscription when the admin approves', async () => {
      const queue = await request(app.getHttpServer())
        .get('/admin/payments?status=pending')
        .set(admin())
        .expect(200);
      expect(queue.body.some((p: { id: string }) => p.id === paymentId)).toBe(true);
      expect(queue.body[0].shopName).toBeTruthy();

      await request(app.getHttpServer())
        .post(`/admin/payments/${paymentId}/review`)
        .set(admin())
        .send({ status: 'approved' })
        .expect(201);

      const plan = await request(app.getHttpServer())
        .get('/billing/plan')
        .set(seller())
        .expect(200);
      expect(plan.body.status).toBe('active');
      expect(plan.body.readOnly).toBe(false);
      expect(plan.body.daysLeft).toBeGreaterThan(80); // 3 months

      // Writes work again.
      await request(app.getHttpServer())
        .post('/products')
        .set(seller())
        .send({ name: 'Back in business', category: 'router', condition: 'new', pricePoisha: 1000, stock: 1 })
        .expect(201);
    });

    it('never reviews the same payment twice', async () => {
      await request(app.getHttpServer())
        .post(`/admin/payments/${paymentId}/review`)
        .set(admin())
        .send({ status: 'rejected' })
        .expect(400);
    });
  });

  describe('admin controls', () => {
    it('sets quota overrides, grants months and toggles OTP per shop', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/admin/shops/${shopId}`)
        .set(admin())
        .send({ aiQuotaOverride: 25, otpLoginEnabled: true, addMonths: 2 })
        .expect(200);
      expect(res.body.ai.quota).toBe(25);
      expect(res.body.otpLoginEnabled).toBe(true);
      expect(res.body.daysLeft).toBeGreaterThan(140); // 3 + 2 months

      const listed = await request(app.getHttpServer())
        .get(`/admin/shops?q=plan`)
        .set(admin())
        .expect(200);
      expect(listed.body[0].ai.quota).toBe(25);
    });
  });
});
