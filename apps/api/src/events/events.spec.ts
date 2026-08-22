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
import { OrdersModule } from '../orders/orders.module';
import { PublicModule } from '../public/public.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { ShopModule } from '../shop/shop.module';
import { EventsModule } from './events.module';
import { ShopEventsService } from './shop-events.service';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';

describe('live shop events (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let events: ShopEventsService;
  let token: string;
  let shopId: string;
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
        PublicModule,
        EventsModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    events = app.get(ShopEventsService);

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'events@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Events Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    shopId = signup.body.shop.id;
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

  describe('the bus', () => {
    it('delivers only to subscribers of that shop', () => {
      const mine: string[] = [];
      const theirs: string[] = [];
      const offMine = events.subscribe(shopId, (e) => mine.push(e.type));
      const offTheirs = events.subscribe('another-shop', (e) => theirs.push(e.type));

      events.emit(shopId, 'order.created');
      expect(mine).toEqual(['order.created']);
      expect(theirs).toEqual([]);

      offMine();
      offTheirs();
      events.emit(shopId, 'order.created');
      expect(mine).toHaveLength(1); // unsubscribed
      expect(events.listenerCount(shopId)).toBe(0);
    });

    it('keeps other listeners alive when one throws', () => {
      const seen: string[] = [];
      const offBad = events.subscribe(shopId, () => {
        throw new Error('broken stream');
      });
      const offGood = events.subscribe(shopId, (e) => seen.push(e.type));

      expect(() => events.emit(shopId, 'order.updated')).not.toThrow();
      expect(seen).toEqual(['order.updated']);
      offBad();
      offGood();
    });
  });

  describe('emitted by real actions', () => {
    it('fires when a buyer places an order and when the seller updates it', async () => {
      const seen: string[] = [];
      const off = events.subscribe(shopId, (e) => seen.push(e.type));

      const order = await request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders`)
        .send({
          productId,
          qty: 1,
          buyerName: 'Rahim',
          buyerPhone: '01911111111',
          channel: 'pickup',
        })
        .expect(201);
      expect(seen).toContain('order.created');

      await request(app.getHttpServer())
        .patch(`/orders/${order.body.orderId}`)
        .set(auth())
        .send({ status: 'pending' })
        .expect(200);
      expect(seen).toContain('order.updated');
      off();
    });
  });

  describe('stream authentication', () => {
    it('mints a stream token for a seller, never for a buyer', async () => {
      const res = await request(app.getHttpServer())
        .get('/events/token')
        .set(auth())
        .expect(200);
      expect(typeof res.body.token).toBe('string');

      await request(app.getHttpServer()).get('/events/token').expect(401);

      const customer = await request(app.getHttpServer())
        .post(`/public/shops/${slug}/account/register`)
        .send({ name: 'Rahim', phone: '01911111111', password: 'buyer-pass' })
        .expect(201);
      await request(app.getHttpServer())
        .get('/events/token')
        .set({ Authorization: `Bearer ${customer.body.token}` })
        .expect(401);
    });

    it('refuses a missing, malformed, customer or full seller token', async () => {
      await request(app.getHttpServer()).get('/events/stream').expect(401);
      await request(app.getHttpServer())
        .get('/events/stream?token=not-a-jwt')
        .expect(401);

      // The 7-day seller JWT must never work in a URL — that is the whole
      // point of the short-lived exchange.
      await request(app.getHttpServer())
        .get(`/events/stream?token=${token}`)
        .expect(401);

      const customer = await request(app.getHttpServer())
        .post(`/public/shops/${slug}/account/register`)
        .send({ name: 'Karim', phone: '01922222222', password: 'buyer-pass' })
        .expect(201);
      await request(app.getHttpServer())
        .get(`/events/stream?token=${customer.body.token}`)
        .expect(401);
    });
  });
});
