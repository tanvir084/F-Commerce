import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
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
 * Pre-orders: sell what is not on the shelf yet. A shop that imports on
 * demand otherwise turns away a buyer who was ready to pay.
 */
describe('pre-orders (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let preOrderId: string;
  let plainId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const slug = 'preorder-shop';
  const expectedAt = new Date(Date.now() + 14 * 86_400_000).toISOString();

  const order = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post(`/public/shops/${slug}/orders`).send(body);
  const productOf = (id: string) =>
    request(app.getHttpServer()).get(`/products/${id}`).set(auth());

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
      email: 'preorder@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Preorder Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    // Out of stock, but the shop imports on demand.
    const pre = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'Mac Mini M4',
        category: 'mini-pc',
        condition: 'new',
        pricePoisha: 12000000,
        stock: 0,
        preOrderEnabled: true,
        preOrderExpectedAt: expectedAt,
        preOrderAdvancePoisha: 500000,
      })
      .expect(201);
    preOrderId = pre.body.id;

    // Out of stock and NOT on pre-order — the existing behaviour.
    const plain = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 300000, stock: 0 })
      .expect(201);
    plainId = plain.body.id;
  });

  afterAll(async () => {
    delete process.env.PUBLIC_ORDER_RATE_LIMIT;
    await app.close();
    await mongod.stop();
  });

  it('offers it to buyers with the promised date and advance', async () => {
    const res = await request(app.getHttpServer()).get(`/public/shops/${slug}`).expect(200);
    const pre = res.body.products.find((p: { id: string }) => p.id === preOrderId);
    expect(pre.inStock).toBe(false);
    expect(pre.preOrder).toMatchObject({ advancePoisha: 500000 });
    expect(pre.preOrder.expectedAt).toContain(expectedAt.slice(0, 10));
  });

  it('still refuses an out-of-stock product that does not take pre-orders', async () => {
    const res = await request(app.getHttpServer()).get(`/public/shops/${slug}`).expect(200);
    const plain = res.body.products.find((p: { id: string }) => p.id === plainId);
    expect(plain.preOrder).toBeNull();

    await order({
      productId: plainId,
      qty: 1,
      buyerName: 'R',
      buyerPhone: '01911111111',
      channel: 'pickup',
    }).expect(400);
  });

  it('takes the order, marks the line, and snapshots the promised date', async () => {
    const res = await order({
      productId: preOrderId,
      qty: 1,
      buyerName: 'Rahim',
      buyerPhone: '01922222222',
      channel: 'pickup',
    }).expect(201);

    const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
    const created = list.body.find((o: { id: string }) => o.id === res.body.orderId);
    expect(created.hasPreOrder).toBe(true);
    expect(created.items[0]).toMatchObject({ preOrder: true, name: 'Mac Mini M4' });
    expect(created.items[0].preOrderExpectedAt).toContain(expectedAt.slice(0, 10));
  });

  it('never drives stock negative — a promise is not a shipment', async () => {
    const res = await order({
      productId: preOrderId,
      qty: 2,
      buyerName: 'Rahim',
      buyerPhone: '01933333333',
      channel: 'pickup',
    }).expect(201);

    await request(app.getHttpServer())
      .patch(`/orders/${res.body.orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);

    // Confirming a pre-order must not take stock the shop does not have.
    expect((await productOf(preOrderId)).body.stock).toBe(0);
  });

  it('cancelling a pre-order does not invent stock that never existed', async () => {
    const res = await order({
      productId: preOrderId,
      qty: 3,
      buyerName: 'Rahim',
      buyerPhone: '01944444444',
      channel: 'pickup',
    }).expect(201);
    const id = res.body.orderId;

    await request(app.getHttpServer()).patch(`/orders/${id}`).set(auth()).send({ status: 'pending' }).expect(200);
    await request(app.getHttpServer()).patch(`/orders/${id}`).set(auth()).send({ status: 'cancelled' }).expect(200);

    expect((await productOf(preOrderId)).body.stock).toBe(0);
  });

  describe('the advance is enforced, not just advertised', () => {
    it('asks the buyer to commit before the order is real', async () => {
      const res = await order({
        productId: preOrderId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01977777777',
        channel: 'pickup',
      }).expect(201);

      // The buyer is told what is still needed — but never why.
      expect(res.body.verification).toEqual({
        otpRequired: false,
        advanceRequiredPoisha: 500000,
      });
      expect(JSON.stringify(res.body)).not.toContain('Pre-order —');

      // The seller sees it as unverified until the money is claimed.
      const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
      const created = list.body.find((o: { id: string }) => o.id === res.body.orderId);
      expect(created.verification.verified).toBe(false);
      expect(created.verification.reasons.join(' ')).toContain('Pre-order');
    });

    it('scales the commitment with quantity', async () => {
      const res = await order({
        productId: preOrderId,
        qty: 3,
        buyerName: 'Rahim',
        buyerPhone: '01988888888',
        channel: 'pickup',
      }).expect(201);
      expect(res.body.verification.advanceRequiredPoisha).toBe(500000 * 3);
    });

    it('clears once the buyer submits the transaction id', async () => {
      const res = await order({
        productId: preOrderId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01999999999',
        channel: 'pickup',
      }).expect(201);

      const claimed = await request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders/${res.body.orderId}/advance`)
        .send({ phone: '01999999999', method: 'bkash', trxId: 'PRE-ORD-1' })
        .expect(201);
      expect(claimed.body.verified).toBe(true);
    });

    it('asks nothing extra of a product with no advance set', async () => {
      const free = await request(app.getHttpServer())
        .post('/products')
        .set(auth())
        .send({
          name: 'Cable', category: 'cable', condition: 'new',
          pricePoisha: 50000, stock: 0, preOrderEnabled: true,
        })
        .expect(201);

      const res = await order({
        productId: free.body.id,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01912121212',
        channel: 'pickup',
      }).expect(201);
      expect(res.body.verification).toBeNull();
    });
  });

  it('sells from stock normally once the goods arrive', async () => {
    await request(app.getHttpServer())
      .patch(`/products/${preOrderId}`)
      .set(auth())
      .send({ stock: 5 })
      .expect(200);

    const res = await order({
      productId: preOrderId,
      qty: 1,
      buyerName: 'Rahim',
      buyerPhone: '01955555555',
      channel: 'pickup',
    }).expect(201);

    const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
    const created = list.body.find((o: { id: string }) => o.id === res.body.orderId);
    // In stock now, so this is an ordinary sale, not a promise.
    expect(created.items[0].preOrder).toBe(false);

    await request(app.getHttpServer())
      .patch(`/orders/${res.body.orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);
    expect((await productOf(preOrderId)).body.stock).toBe(4);
  });

  it('mixes a stocked line and a pre-order line in one basket', async () => {
    await request(app.getHttpServer())
      .patch(`/products/${plainId}`)
      .set(auth())
      .send({ stock: 3 })
      .expect(200);
    // Take the pre-order product back out of stock.
    await request(app.getHttpServer())
      .patch(`/products/${preOrderId}`)
      .set(auth())
      .send({ stock: 0 })
      .expect(200);

    const res = await order({
      items: [
        { productId: plainId, qty: 1 },
        { productId: preOrderId, qty: 1 },
      ],
      buyerName: 'Rahim',
      buyerPhone: '01966666666',
      channel: 'pickup',
    }).expect(201);

    await request(app.getHttpServer())
      .patch(`/orders/${res.body.orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);

    const list = await request(app.getHttpServer()).get('/orders').set(auth()).expect(200);
    const created = list.body.find((o: { id: string }) => o.id === res.body.orderId);
    expect(created.hasPreOrder).toBe(true);
    const router = created.items.find((i: { name: string }) => i.name === 'Archer C6');
    const mac = created.items.find((i: { name: string }) => i.name === 'Mac Mini M4');
    expect(router.preOrder).toBe(false);
    expect(mac.preOrder).toBe(true);

    // Only the stocked line moved.
    expect((await productOf(plainId)).body.stock).toBe(2);
    expect((await productOf(preOrderId)).body.stock).toBe(0);
  });
});
