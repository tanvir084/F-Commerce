import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { OrderRepository } from '../database/repositories/order.repository';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { ShopModule } from '../shop/shop.module';
import { PublicModule } from '../public/public.module';
import { OrdersModule } from './orders.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/**
 * Guest tracking links, the advance ledger, and the chat handles the
 * storefront buttons need.
 */
describe('chat, payment & tracking (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let productId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const slug = 'quickwin-shop';
  const post = (path: string) =>
    request(app.getHttpServer()).post(`/public/shops/${slug}${path}`);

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
        OrdersModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'quickwin@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Quickwin Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 289900, stock: 50 })
      .expect(201);
    productId = product.body.id;
  });

  afterAll(async () => {
    delete process.env.PUBLIC_ORDER_RATE_LIMIT;
    await app.close();
    await mongod.stop();
  });

  const order = async (phone: string) => {
    const res = await post('/orders')
      .send({ productId, qty: 1, buyerName: 'Rahim', buyerPhone: phone, channel: 'pickup' })
      .expect(201);
    return res.body.orderId as string;
  };

  describe('chat handles', () => {
    it('publishes them to the storefront once set, and hides them until then', async () => {
      const before = await request(app.getHttpServer()).get(`/public/shops/${slug}`).expect(200);
      expect(before.body.shop.whatsapp).toBeNull();
      expect(before.body.shop.messenger).toBeNull();

      await request(app.getHttpServer())
        .patch('/shops/me')
        .set(auth())
        .send({ whatsapp: '01711111111', messenger: 'techmohol' })
        .expect(200);

      const after = await request(app.getHttpServer()).get(`/public/shops/${slug}`).expect(200);
      expect(after.body.shop).toMatchObject({ whatsapp: '01711111111', messenger: 'techmohol' });
    });
  });

  describe('guest tracking link', () => {
    it('gives every order an unguessable token the seller can share', async () => {
      const id = await order('01911111111');
      const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
      const found = list.body.find((o: { id: string }) => o.id === id);
      expect(found.trackToken).toMatch(/^[\w-]{12}$/);

      // Two orders never share a token.
      const id2 = await order('01911111112');
      const found2 = list.body.find((o: { id: string }) => o.id === id2);
      expect(found2?.trackToken).not.toBe(found.trackToken);
    });

    it('shows status without a login, and never leaks buyer or seller detail', async () => {
      const id = await order('01922222222');
      const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
      const { trackToken } = list.body.find((o: { id: string }) => o.id === id);

      const res = await request(app.getHttpServer())
        .get(`/public/track/${trackToken}`)
        .expect(200);

      expect(res.body).toMatchObject({ status: 'requested', codDuePoisha: 289900 });
      expect(res.body.items[0]).toMatchObject({ name: 'Archer C6', qty: 1 });
      expect(res.body.shop.slug).toBe(slug);

      // The tracking page is for the buyer, not a data leak.
      const body = JSON.stringify(res.body);
      expect(body).not.toContain('01922222222'); // the buyer's own phone
      expect(body).not.toContain('buyPrice');
      expect(body).not.toContain('fraud');
      expect(body).not.toContain('address');
    });

    it('backfills orders that predate tracking, so every buyer can be given a link', async () => {
      // Simulate a legacy row by stripping the token the schema just added.
      const id = await order('01915151515');
      const conn = app.get<import('mongoose').Connection>(getConnectionToken());
      const orders = conn.collection('orders');
      const oid = new Types.ObjectId(id);
      await orders.updateOne({ _id: oid }, { $unset: { trackToken: '' } });
      expect((await orders.findOne({ _id: oid }))?.trackToken).toBeUndefined();

      // Boot-time backfill, run directly.
      await app.get(OrderRepository).onModuleInit();

      const filled = (await orders.findOne({ _id: oid }))?.trackToken as string;
      expect(filled).toMatch(/^[\w-]{12}$/);
      await request(app.getHttpServer()).get(`/public/track/${filled}`).expect(200);
    });

    it('404s an unknown token', async () => {
      await request(app.getHttpServer()).get('/public/track/nope-nope-no').expect(404);
    });

    it('follows the order as the seller moves it along', async () => {
      const id = await order('01933333333');
      const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
      const { trackToken } = list.body.find((o: { id: string }) => o.id === id);

      await request(app.getHttpServer()).patch(`/orders/${id}`).set(auth()).send({ status: 'pending' }).expect(200);
      await request(app.getHttpServer()).patch(`/orders/${id}`).set(auth()).send({ status: 'delivered' }).expect(200);

      const res = await request(app.getHttpServer()).get(`/public/track/${trackToken}`).expect(200);
      expect(res.body.status).toBe('delivered');
      expect(res.body.deliveredAt).not.toBeNull();
    });
  });

  describe('advance ledger', () => {
    /** Turn the shield on so every order asks for an advance. */
    beforeAll(async () => {
      await request(app.getHttpServer())
        .patch('/shops/me')
        .set(auth())
        .send({ rtoShield: { enabled: true, applyTo: 'all', requireOtp: false, advancePoisha: 20000 } })
        .expect(200);
    });

    const claim = (orderId: string, phone: string, trxId: string) =>
      post(`/orders/${orderId}/advance`).send({ phone, method: 'bkash', trxId });

    it('flags the same transaction id claimed on two orders', async () => {
      const a = await order('01944444444');
      const b = await order('01955555555');
      await claim(a, '01944444444', '9F2K7X1Q').expect(201);
      await claim(b, '01955555555', '9f2k7x1q').expect(201); // same id, different case

      const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
      const rows = list.body.filter((o: { id: string }) => [a, b].includes(o.id));
      expect(rows).toHaveLength(2);
      expect(rows.every((o: { duplicateAdvance: boolean }) => o.duplicateAdvance)).toBe(true);
    });

    it('leaves a genuine single claim unflagged', async () => {
      const c = await order('01966666666');
      await claim(c, '01966666666', 'UNIQUE-TRX-1').expect(201);
      const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
      const row = list.body.find((o: { id: string }) => o.id === c);
      expect(row.duplicateAdvance).toBe(false);
    });

    it('lists unchecked advances, and drops them once the seller verifies', async () => {
      const before = await request(app.getHttpServer())
        .get('/orders/advances/unverified')
        .set(auth())
        .expect(200);
      expect(before.body.length).toBeGreaterThan(0);
      const target = before.body[0];
      expect(target.verification.advanceClaim.verifiedAt).toBeNull();

      await request(app.getHttpServer())
        .post(`/orders/${target.id}/advance/verify`)
        .set(auth())
        .expect(201);

      const after = await request(app.getHttpServer())
        .get('/orders/advances/unverified')
        .set(auth())
        .expect(200);
      expect(after.body.map((o: { id: string }) => o.id)).not.toContain(target.id);
      expect(before.body.length - after.body.length).toBe(1);
    });

    it('flags a clash even when the other order is outside the current filter', async () => {
      // The flag is recorded on the claim, not recomputed per page — so a
      // clash with an order in another status still shows.
      const older = await order('01912121212');
      await claim(older, '01912121212', 'CROSS-FILTER-1').expect(201);
      // Move it out of "requested" so a status-filtered list cannot see it.
      await request(app.getHttpServer())
        .patch(`/orders/${older}`)
        .set(auth())
        .send({ status: 'pending' })
        .expect(200);

      const newer = await order('01913131313');
      await claim(newer, '01913131313', 'CROSS-FILTER-1').expect(201);

      const requested = await request(app.getHttpServer())
        .get('/orders?status=requested')
        .set(auth())
        .expect(200);
      const row = requested.body.find((o: { id: string }) => o.id === newer);
      expect(row.duplicateAdvance).toBe(true);

      // And the earlier order is flagged too, though it was claimed first.
      const pending = await request(app.getHttpServer())
        .get('/orders?status=pending')
        .set(auth())
        .expect(200);
      const first = pending.body.find((o: { id: string }) => o.id === older);
      expect(first.duplicateAdvance).toBe(true);
    });

    it('refuses a claim on an order that is already cancelled', async () => {
      const dead = await order('01914141414');
      await request(app.getHttpServer())
        .patch(`/orders/${dead}`)
        .set(auth())
        .send({ status: 'cancelled' })
        .expect(200);

      await claim(dead, '01914141414', 'TOO-LATE-1').expect(400);
    });

    it('404s verifying an order with no claim', async () => {
      const plain = await order('01977777777');
      await request(app.getHttpServer())
        .post(`/orders/${plain}/advance/verify`)
        .set(auth())
        .expect(404);
    });
  });
});
