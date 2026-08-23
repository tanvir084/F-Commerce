import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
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
 * COD reconciliation: delivered is not paid. The courier collects the cash
 * from the buyer and settles later, minus its fee — so the shop needs to
 * know what is still owed, by whom, and for how long.
 */
describe('COD payout reconciliation (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let conn: Connection;
  let token: string;
  let productId: string;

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
    conn = app.get<Connection>(getConnectionToken());

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'cod@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'COD Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 100000, stock: 200 })
      .expect(201);
    productId = product.body.id;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  /** A courier order carried to `delivered`, optionally aged. */
  async function deliveredOrder(opts: {
    courier: string;
    phone: string;
    deliveredDaysAgo?: number;
    channel?: 'courier' | 'pickup';
    qty?: number;
  }) {
    const res = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Rahim',
        buyerPhone: opts.phone,
        channel: opts.channel ?? 'courier',
        courier: opts.courier,
        address: 'House 1',
        district: 'Dhaka',
        thana: 'Mirpur',
        items: [{ productId, qty: opts.qty ?? 1 }],
      })
      .expect(201);
    const id = res.body.id as string;

    await request(app.getHttpServer())
      .patch(`/orders/${id}`)
      .set(auth())
      .send({ status: 'delivered' })
      .expect(200);

    if (opts.deliveredDaysAgo) {
      const when = new Date(Date.now() - opts.deliveredDaysAgo * 86_400_000);
      await conn
        .collection('orders')
        .updateOne({ _id: new Types.ObjectId(id) }, { $set: { deliveredAt: when } });
    }
    return id;
  }

  const receivables = () =>
    request(app.getHttpServer()).get('/orders/cod/receivables').set(auth());

  it('counts a delivered parcel as owed, grouped by the courier holding it', async () => {
    await deliveredOrder({ courier: 'Steadfast', phone: '01911111111' });
    await deliveredOrder({ courier: 'Steadfast', phone: '01911111112' });
    await deliveredOrder({ courier: 'Pathao', phone: '01911111113' });

    const res = await receivables().expect(200);
    expect(res.body.parcels).toBe(3);
    expect(res.body.totalOwedPoisha).toBe(100000 * 3);

    const steadfast = res.body.byCourier.find((c: { courier: string }) => c.courier === 'steadfast');
    const pathao = res.body.byCourier.find((c: { courier: string }) => c.courier === 'pathao');
    expect(steadfast).toMatchObject({ parcels: 2, owedPoisha: 200000 });
    expect(pathao).toMatchObject({ parcels: 1, owedPoisha: 100000 });
    // Biggest debt first — that is the courier worth chasing.
    expect(res.body.byCourier[0].courier).toBe('steadfast');
  });

  it('never counts a pickup order — nobody else is holding that cash', async () => {
    await deliveredOrder({ courier: '', phone: '01922222222', channel: 'pickup' });
    const res = await receivables().expect(200);
    expect(res.body.parcels).toBe(3); // unchanged from the previous test
  });

  it('ages the debt so a late settlement is visible', async () => {
    await deliveredOrder({ courier: 'RedX', phone: '01933333333', deliveredDaysAgo: 12 });
    const res = await receivables().expect(200);
    const redx = res.body.byCourier.find((c: { courier: string }) => c.courier === 'redx');
    expect(redx.oldestDays).toBe(12);

    const row = res.body.orders.find((o: { waitingDays: number }) => o.waitingDays === 12);
    expect(row).toBeDefined();
  });

  it('records what actually landed — the fee the courier deducted, not the full amount', async () => {
    const id = await deliveredOrder({ courier: 'Steadfast', phone: '01944444444' });
    const before = (await receivables().expect(200)).body.totalOwedPoisha;

    // ৳1000 collected, courier kept ৳80.
    const paid = await request(app.getHttpServer())
      .post(`/orders/${id}/cod-payout`)
      .set(auth())
      .send({ amountPoisha: 92000, note: 'weekly settlement, ৳80 fee' })
      .expect(201);
    expect(paid.body.codPayout).toMatchObject({ amountPoisha: 92000 });

    const after = (await receivables().expect(200)).body.totalOwedPoisha;
    expect(before - after).toBe(100000); // the debt clears in full
  });

  it('refuses a second payout on the same order', async () => {
    const id = await deliveredOrder({ courier: 'Steadfast', phone: '01955555555' });
    await request(app.getHttpServer())
      .post(`/orders/${id}/cod-payout`)
      .set(auth())
      .send({ amountPoisha: 92000 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/orders/${id}/cod-payout`)
      .set(auth())
      .send({ amountPoisha: 92000 })
      .expect(400);
  });

  it('refuses a payout on an order that was never delivered', async () => {
    const res = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'R', buyerPhone: '01966666666', channel: 'courier',
        address: 'x', district: 'Dhaka', thana: 'Mirpur',
        items: [{ productId, qty: 1 }],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/orders/${res.body.id}/cod-payout`)
      .set(auth())
      .send({ amountPoisha: 100000 })
      .expect(400);
  });

  it('can undo a mis-entered settlement', async () => {
    const id = await deliveredOrder({ courier: 'Pathao', phone: '01977777777' });
    await request(app.getHttpServer())
      .post(`/orders/${id}/cod-payout`)
      .set(auth())
      .send({ amountPoisha: 92000 })
      .expect(201);
    const settled = (await receivables().expect(200)).body.parcels;

    await request(app.getHttpServer())
      .delete(`/orders/${id}/cod-payout`)
      .set(auth())
      .expect(200);

    const reopened = (await receivables().expect(200)).body.parcels;
    expect(reopened - settled).toBe(1);
  });

  it('reports what is owed separately from what is still in flight', async () => {
    const res = await request(app.getHttpServer())
      .get('/analytics/summary')
      .set(auth())
      .expect(200);

    const { tiles } = res.body;
    const owed = (await receivables().expect(200)).body;

    // The report and the receivables screen agree.
    expect(tiles.codOwedPoisha).toBe(owed.totalOwedPoisha);
    expect(tiles.codOwedCount).toBe(owed.parcels);
    expect(tiles.codOwedOldestDays).toBeGreaterThanOrEqual(12);

    // In-flight is a genuinely different number. The undelivered order from
    // the test above sits in "pending" — the buyer has not paid anyone yet —
    // and must NOT appear as money a courier is holding.
    expect(tiles.codPendingCount).toBe(1);
    expect(
      owed.orders.some((o: { status: string }) => o.status !== 'delivered'),
    ).toBe(false);
  });
});
