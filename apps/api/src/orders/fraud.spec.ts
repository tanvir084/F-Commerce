import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { OrdersModule } from './orders.module';
import { riskLevel } from './fraud.util';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

const REPEAT = '01911111111'; // 2 delivered
const RISKY = '01922222222'; // 2 cancelled, nothing delivered
const FRESH = '01933333333'; // first order

describe('fraud signals (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let productId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  const placeOrder = async (phone: string) => {
    const res = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Buyer',
        buyerPhone: phone,
        items: [{ productId, qty: 1 }],
      })
      .expect(201);
    return res.body.id as string;
  };

  const setStatus = (id: string, status: string) =>
    request(app.getHttpServer())
      .patch(`/orders/${id}`)
      .set(auth())
      .send({ status })
      .expect(200);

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
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'fraud@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Fraud Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 289900, stock: 50 });
    productId = product.body.id;

    // Build history: REPEAT delivers twice, RISKY cancels twice.
    for (let i = 0; i < 2; i++) {
      await setStatus(await placeOrder(REPEAT), 'delivered');
      await setStatus(await placeOrder(RISKY), 'cancelled');
    }
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  it('classifies risk levels in the unit itself', () => {
    expect(riskLevel({ priorOrders: 0, delivered: 0, returned: 0, cancelled: 0 })).toBe('new');
    expect(riskLevel({ priorOrders: 3, delivered: 3, returned: 0, cancelled: 0 })).toBe('good');
    expect(riskLevel({ priorOrders: 3, delivered: 2, returned: 1, cancelled: 0 })).toBe('watch');
    expect(riskLevel({ priorOrders: 2, delivered: 0, returned: 0, cancelled: 2 })).toBe('high');
    expect(riskLevel({ priorOrders: 4, delivered: 1, returned: 2, cancelled: 1 })).toBe('high');
  });

  it('attaches per-phone fraud signals to listed orders', async () => {
    // A new incoming order from each phone.
    await placeOrder(REPEAT);
    await placeOrder(RISKY);
    await placeOrder(FRESH);

    const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
    const byPhone = (phone: string) =>
      list.body.find(
        (o: { buyerPhone: string; status: string }) =>
          o.buyerPhone === phone && o.status === 'pending',
      );

    const repeat = byPhone(REPEAT);
    expect(repeat.fraud).toEqual({ priorOrders: 2, delivered: 2, returned: 0, cancelled: 0, risk: 'good' });

    const risky = byPhone(RISKY);
    expect(risky.fraud).toEqual({ priorOrders: 2, delivered: 0, returned: 0, cancelled: 2, risk: 'high' });

    const fresh = byPhone(FRESH);
    expect(fresh.fraud.risk).toBe('new');
    expect(fresh.fraud.priorOrders).toBe(0);
  });

  it('fraud-check endpoint returns local history and the (null) external report', async () => {
    const res = await request(app.getHttpServer())
      .get(`/orders/fraud-check/${RISKY}`)
      .set(auth())
      .expect(200);

    expect(res.body.local.cancelled).toBe(2);
    expect(res.body.local.risk).toBe('high');
    expect(res.body.external).toBeNull(); // no adapter configured
    expect(res.body.externalProvider).toBe('none');
  });

  it('history is tenant-scoped: another shop sees the same phone as new', async () => {
    const other = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'fraud-other@example.com',
      password: 'password123',
      shopNameBn: 'অন্য',
      shopNameEn: 'Other Fraud Shop',
      contactPhone: '01800000000',
    });
    const res = await request(app.getHttpServer())
      .get(`/orders/fraud-check/${RISKY}`)
      .set({ Authorization: `Bearer ${other.body.token}` })
      .expect(200);
    expect(res.body.local).toEqual({ priorOrders: 0, delivered: 0, returned: 0, cancelled: 0, risk: 'new' });
  });
});
