import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { CouponsModule } from '../coupons/coupons.module';
import { CustomersModule } from '../customers/customers.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { EventsModule } from '../events/events.module';
import { OrdersModule } from '../orders/orders.module';
import { PublicModule } from '../public/public.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { ShopModule } from '../shop/shop.module';
import { PushModule } from './push.module';
import { PushService } from './push.service';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
// A real VAPID pair (public/private) so the service enables itself; nothing
// is ever actually sent — web-push is stubbed below.
process.env.VAPID_PUBLIC_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
process.env.VAPID_PRIVATE_KEY = 'UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls';
process.env.VAPID_SUBJECT = 'mailto:test@example.com';

const SUBSCRIPTION = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
  keys: {
    p256dh:
      'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

describe('web push (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let push: PushService;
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
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        ShopModule,
        OrdersModule,
        CustomersModule,
        CouponsModule,
        ReviewsModule,
        EventsModule,
        PushModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    push = app.get(PushService);

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'push@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Push Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    const me = await request(app.getHttpServer()).get('/shops/me').set(auth());
    slug = me.body.slug;

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 100_000, stock: 10 });
    productId = product.body.id;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  it('publishes the public key to the storefront when configured', async () => {
    const page = await request(app.getHttpServer())
      .get(`/public/shops/${slug}`)
      .expect(200);
    expect(page.body.shop.pushPublicKey).toBe(process.env.VAPID_PUBLIC_KEY);
    expect(push.enabled).toBe(true);
  });

  it('stores a subscription and treats a repeat as the same one', async () => {
    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/push/subscribe`)
      .send({ ...SUBSCRIPTION, phone: '01911111111' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/push/subscribe`)
      .send({ ...SUBSCRIPTION, phone: '01911111111' })
      .expect(201);

    const status = await request(app.getHttpServer())
      .get('/push/status')
      .set(auth())
      .expect(200);
    expect(status.body).toEqual({ enabled: true, subscribers: 1 });
  });

  it('rejects a malformed subscription', async () => {
    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/push/subscribe`)
      .send({ endpoint: 'https://fcm.googleapis.com/fcm/send/x' })
      .expect(400);
  });

  it('rejects endpoints that are not a known push service (SSRF guard)', async () => {
    // The API POSTs to stored endpoints later — an internal address here
    // would turn broadcasts into server-side requests of the buyer's choice.
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x', // not https
      'https://169.254.169.254/latest/meta-data', // cloud metadata
      'https://evil.example.com/collect',
      'https://notgoogleapis.com/fcm/send/x', // suffix look-alike
    ]) {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/push/subscribe`)
        .send({ ...SUBSCRIPTION, endpoint })
        .expect(400);
    }
  });

  it('sends a broadcast to every subscriber of that shop only', async () => {
    const sent: string[] = [];
    const webpush = await import('web-push');
    const spy = jest
      .spyOn(webpush.default, 'sendNotification')
      .mockImplementation(async (sub) => {
        sent.push((sub as { endpoint: string }).endpoint);
        return {} as never;
      });

    const res = await request(app.getHttpServer())
      .post('/push/broadcast')
      .set(auth())
      .send({ title: 'ঈদ অফার', body: 'সব SSD-তে ১০% ছাড়' })
      .expect(201);

    expect(res.body).toMatchObject({ sent: 1, removed: 0, total: 1 });
    expect(sent).toEqual([SUBSCRIPTION.endpoint]);
    spy.mockRestore();
  });

  it('drops a subscription the browser says is gone', async () => {
    const webpush = await import('web-push');
    const spy = jest
      .spyOn(webpush.default, 'sendNotification')
      .mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 410 }));

    const res = await request(app.getHttpServer())
      .post('/push/broadcast')
      .set(auth())
      .send({ title: 'x', body: 'y' })
      .expect(201);

    expect(res.body).toMatchObject({ sent: 0, removed: 1 });
    const status = await request(app.getHttpServer())
      .get('/push/status')
      .set(auth())
      .expect(200);
    expect(status.body.subscribers).toBe(0); // never retried again
    spy.mockRestore();
  });

  it('notifies the buyer when their order status changes', async () => {
    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/push/subscribe`)
      .send({ ...SUBSCRIPTION, endpoint: 'https://fcm.googleapis.com/fcm/send/sub-2', phone: '01922222222' })
      .expect(201);

    const order = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({
        productId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01922222222',
        channel: 'pickup',
      })
      .expect(201);

    const payloads: string[] = [];
    const webpush = await import('web-push');
    const spy = jest
      .spyOn(webpush.default, 'sendNotification')
      .mockImplementation(async (_sub, payload) => {
        payloads.push(String(payload));
        return {} as never;
      });

    await request(app.getHttpServer())
      .patch(`/orders/${order.body.orderId}`)
      .set(auth())
      .send({ status: 'pending' })
      .expect(200);

    // The push is fire-and-forget; give the microtask queue a turn.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(payloads).toHaveLength(1);
    expect(JSON.parse(payloads[0]).title).toContain('confirm');
    spy.mockRestore();
  });
});
