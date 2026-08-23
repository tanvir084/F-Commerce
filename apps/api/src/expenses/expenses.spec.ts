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
import { OrdersModule } from '../orders/orders.module';
import { ExpensesModule } from './expenses.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/**
 * Running costs. Buy price already lives on the product, so these are the
 * courier bills, packaging and boosting that turn gross margin into what the
 * shop actually kept.
 */
describe('expense ledger (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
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
        ExpensesModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'expenses@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Expense Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    // Sold at ৳1000, bought at ৳600 → ৳400 gross margin.
    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'Archer C6',
        category: 'router',
        condition: 'new',
        pricePoisha: 100000,
        buyPricePoisha: 60000,
        stock: 50,
      })
      .expect(201);
    productId = product.body.id;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  const addExpense = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/expenses').set(auth()).send(body);

  it('records a cost against a category and lists it newest first', async () => {
    await addExpense({ category: 'courier', amountPoisha: 15000, note: 'Steadfast weekly bill' }).expect(201);
    await addExpense({ category: 'packaging', amountPoisha: 5000, note: '500 poly bags' }).expect(201);

    const res = await request(app.getHttpServer()).get('/expenses').set(auth()).expect(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({ category: 'packaging', amountPoisha: 5000 });
  });

  it('rejects a category it does not know', async () => {
    await addExpense({ category: 'crypto', amountPoisha: 100, note: 'nope' }).expect(400);
  });

  it('lets a seller backdate a bill so it lands in the right month', async () => {
    const when = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const res = await addExpense({
      category: 'advertising',
      amountPoisha: 30000,
      note: 'Facebook boost',
      spentAt: when,
    }).expect(201);
    expect(res.body.spentAt).toContain(when.slice(0, 10));
  });

  it('turns gross margin into net profit, broken down by category', async () => {
    // Two sales: ৳2000 revenue, ৳1200 cost → ৳800 gross margin.
    for (const phone of ['01911111111', '01911111112']) {
      await request(app.getHttpServer())
        .post('/orders')
        .set(auth())
        .send({
          buyerName: 'R',
          buyerPhone: phone,
          channel: 'pickup',
          items: [{ productId, qty: 1 }],
        })
        .expect(201);
    }

    const res = await request(app.getHttpServer())
      .get('/analytics/summary')
      .set(auth())
      .expect(200);

    expect(res.body.profit.month.profitPoisha).toBe(80000); // gross margin
    // ৳150 courier + ৳50 packaging + ৳300 advertising = ৳500 spent.
    expect(res.body.expenses.monthPoisha).toBe(50000);
    expect(res.body.expenses.netProfitPoisha).toBe(80000 - 50000);

    const top = res.body.expenses.byCategory[0];
    expect(top).toMatchObject({ category: 'advertising', amountPoisha: 30000 });
  });

  it('deletes a mis-entered cost and the report follows', async () => {
    const list = await request(app.getHttpServer()).get('/expenses').set(auth()).expect(200);
    const boost = list.body.find((e: { category: string }) => e.category === 'advertising');

    await request(app.getHttpServer())
      .delete(`/expenses/${boost.id}`)
      .set(auth())
      .expect(200);

    const res = await request(app.getHttpServer()).get('/analytics/summary').set(auth()).expect(200);
    expect(res.body.expenses.monthPoisha).toBe(20000);
    expect(res.body.expenses.netProfitPoisha).toBe(80000 - 20000);
  });

  it("keeps one shop's costs out of another's books", async () => {
    const other = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'other-expenses@example.com',
      password: 'password123',
      shopNameBn: 'অন্য',
      shopNameEn: 'Other Expense Shop',
      contactPhone: '01800000000',
    });
    const res = await request(app.getHttpServer())
      .get('/expenses')
      .set({ Authorization: `Bearer ${other.body.token}` })
      .expect(200);
    expect(res.body).toEqual([]);
  });
});
