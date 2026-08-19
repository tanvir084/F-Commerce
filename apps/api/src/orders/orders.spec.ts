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
import { OrdersModule } from './orders.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

const day = 24 * 60 * 60 * 1000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();

describe('orders + analytics (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let routerId: string;
  let ssdId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        OrdersModule,
        AnalyticsModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'orders@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Order Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const router = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 289900, stock: 5 });
    routerId = router.body.id;

    const ssd = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Samsung 980', category: 'ssd', condition: 'pre-owned', pricePoisha: 380000, stock: 3 });
    ssdId = ssd.body.id;

    // 10% off SSDs — the order must snapshot the sale price.
    await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({ name: 'ssd sale', type: 'percent', value: 10, categories: ['ssd'], startsAt: iso(-1), endsAt: iso(5) });
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  let orderId: string;

  it('creates an order snapshotting discounted prices and computing COD', async () => {
    const res = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Rahim',
        buyerPhone: '01911111111',
        address: 'Mirpur, Dhaka',
        items: [
          { productId: routerId, qty: 2 },
          { productId: ssdId, qty: 1 },
        ],
        courierPoisha: 8000,
        advancePoisha: 10000,
      })
      .expect(201);

    orderId = res.body.id;
    const ssdLine = res.body.items.find((i: { name: string }) => i.name === 'Samsung 980');
    expect(ssdLine.unitPricePoisha).toBe(342000); // 380000 - 10%
    expect(res.body.subtotalPoisha).toBe(289900 * 2 + 342000);
    expect(res.body.codDuePoisha).toBe(289900 * 2 + 342000 + 8000 - 10000);
    expect(res.body.status).toBe('pending');
  });

  it('decrements stock on order creation', async () => {
    const router = await request(app.getHttpServer())
      .get(`/products/${routerId}`)
      .set(auth());
    expect(router.body.stock).toBe(3); // 5 - 2

    const ssd = await request(app.getHttpServer()).get(`/products/${ssdId}`).set(auth());
    expect(ssd.body.stock).toBe(2); // 3 - 1
  });

  it('marks delivered, then blocks terminal transitions', async () => {
    const delivered = await request(app.getHttpServer())
      .patch(`/orders/${orderId}`)
      .set(auth())
      .send({ status: 'delivered' })
      .expect(200);
    expect(delivered.body.deliveredAt).toBeTruthy();

    const returned = await request(app.getHttpServer())
      .patch(`/orders/${orderId}`)
      .set(auth())
      .send({ status: 'returned' })
      .expect(200);
    expect(returned.body.status).toBe('returned');

    await request(app.getHttpServer())
      .patch(`/orders/${orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(400); // terminal
  });

  it('returned orders restore stock', async () => {
    const router = await request(app.getHttpServer())
      .get(`/products/${routerId}`)
      .set(auth());
    expect(router.body.stock).toBe(5); // back to original
  });

  it('analytics summary reflects sales, excluding returned orders', async () => {
    // A fresh order that stays pending — the only live sale.
    await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Karim',
        buyerPhone: '01922222222',
        items: [{ productId: ssdId, qty: 2 }],
        courierPoisha: 15000,
      })
      .expect(201);

    const res = await request(app.getHttpServer())
      .get('/analytics/summary')
      .set(auth())
      .expect(200);

    const { tiles, weeks, bestSellers } = res.body;
    expect(tiles.todayPoisha).toBe(342000 * 2); // returned order excluded
    expect(tiles.todayOrders).toBe(1);
    expect(tiles.codPendingPoisha).toBe(342000 * 2 + 15000);
    expect(tiles.codPendingCount).toBe(1);

    const thisWeek = weeks[weeks.length - 1];
    expect(thisWeek.usedPoisha).toBe(342000 * 2); // SSD is pre-owned
    expect(thisWeek.newPoisha).toBe(0);

    expect(bestSellers[0].name).toBe('Samsung 980');
    expect(bestSellers[0].revenuePoisha).toBe(342000 * 2);
  });

  it('rejects an advance larger than the total and enforces tenancy', async () => {
    await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'X',
        buyerPhone: '019',
        items: [{ productId: ssdId, qty: 1 }],
        advancePoisha: 99999999,
      })
      .expect(400);

    const other = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'other-orders@example.com',
      password: 'password123',
      shopNameBn: 'অন্য',
      shopNameEn: 'Other Order Shop',
      contactPhone: '01800000000',
    });
    const list = await request(app.getHttpServer())
      .get('/orders')
      .set({ Authorization: `Bearer ${other.body.token}` })
      .expect(200);
    expect(list.body).toHaveLength(0);
  });
});
