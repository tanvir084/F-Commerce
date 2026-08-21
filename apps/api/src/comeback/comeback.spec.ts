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
import { PushModule } from '../push/push.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { ShopModule } from '../shop/shop.module';
import { ComebackModule } from './comeback.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
process.env.PUBLIC_NOTIFY_RATE_LIMIT = '50';
process.env.PUBLIC_ORDER_RATE_LIMIT = '50';

const BUYER = '01911111111';
const OTHER = '01922222222';

describe('abandoned checkouts & wishlist (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let slug: string;
  let productId: string;
  let otherProductId: string;
  let customerToken: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const buyer = () => ({ Authorization: `Bearer ${customerToken}` });
  const accountUrl = (path: string) => `/public/shops/${slug}/account${path}`;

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
        ComebackModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'comeback@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Comeback Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    const me = await request(app.getHttpServer()).get('/shops/me').set(auth());
    slug = me.body.slug;

    const make = async (name: string, price: number) => {
      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth())
        .send({ name, category: 'router', condition: 'new', pricePoisha: price, stock: 20 });
      return res.body.id as string;
    };
    productId = await make('Archer C6', 300_000);
    otherProductId = await make('Mi Router 4C', 130_000);

    const account = await request(app.getHttpServer())
      .post(accountUrl('/register'))
      .send({ name: 'Rahim', phone: BUYER, password: 'buyer-pass-1' })
      .expect(201);
    customerToken = account.body.token;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  describe('abandoned checkouts', () => {
    it('records a started checkout and shows it to the seller', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/abandoned`)
        .send({ productId, phone: BUYER, name: 'Rahim', qty: 2 })
        .expect(201);

      const list = await request(app.getHttpServer())
        .get('/abandoned')
        .set(auth())
        .expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({
        productName: 'Archer C6',
        phone: BUYER,
        qty: 2,
        inStock: true,
      });
    });

    it('treats a re-opened checkout as the same lead', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/abandoned`)
        .send({ productId, phone: BUYER, qty: 3 })
        .expect(201);

      const list = await request(app.getHttpServer()).get('/abandoned').set(auth());
      expect(list.body).toHaveLength(1);
      expect(list.body[0].qty).toBe(3);
    });

    it('ignores an invalid phone and an unknown product', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/abandoned`)
        .send({ productId, phone: '12345' })
        .expect(400);

      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/abandoned`)
        .send({ productId: '6a0000000000000000000000', phone: OTHER })
        .expect(404);
    });

    it('never chases a buyer the shop blocked', async () => {
      await request(app.getHttpServer())
        .post('/blocklist')
        .set(auth())
        .send({ phone: OTHER })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post(`/public/shops/${slug}/abandoned`)
        .send({ productId, phone: OTHER })
        .expect(201);
      expect(res.body.saved).toBe(false);

      const list = await request(app.getHttpServer()).get('/abandoned').set(auth());
      expect(list.body.map((r: { phone: string }) => r.phone)).not.toContain(OTHER);
    });

    it('closes itself when the buyer comes back and orders', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/orders`)
        .send({
          productId,
          qty: 1,
          buyerName: 'Rahim',
          buyerPhone: BUYER,
          channel: 'pickup',
        })
        .expect(201);

      const list = await request(app.getHttpServer()).get('/abandoned').set(auth());
      expect(list.body).toHaveLength(0); // recovered, off the follow-up list
    });

    it('lets the seller mark one as handled', async () => {
      await request(app.getHttpServer())
        .post(`/public/shops/${slug}/abandoned`)
        .send({ productId: otherProductId, phone: BUYER })
        .expect(201);

      const list = await request(app.getHttpServer()).get('/abandoned').set(auth());
      expect(list.body).toHaveLength(1);

      await request(app.getHttpServer())
        .post(`/abandoned/${list.body[0].id}/handled`)
        .set(auth())
        .expect(201);

      const after = await request(app.getHttpServer()).get('/abandoned').set(auth());
      expect(after.body).toHaveLength(0);
    });
  });

  describe('wishlist', () => {
    it('saves a product with the price at the time of saving', async () => {
      await request(app.getHttpServer())
        .post(accountUrl(`/wishlist/${productId}`))
        .set(buyer())
        .expect(201);

      const list = await request(app.getHttpServer())
        .get(accountUrl('/wishlist'))
        .set(buyer())
        .expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({
        name: 'Archer C6',
        pricePoisha: 300_000,
        priceAtAddPoisha: 300_000,
        droppedByPoisha: 0,
      });
    });

    it('requires a customer token, not a seller one', async () => {
      await request(app.getHttpServer())
        .get(accountUrl('/wishlist'))
        .set(auth())
        .expect(401);
      await request(app.getHttpServer()).get(accountUrl('/wishlist')).expect(401);
    });

    it('reports a drop once the seller lowers the price', async () => {
      await request(app.getHttpServer())
        .patch(`/products/${productId}`)
        .set(auth())
        .send({ pricePoisha: 250_000 })
        .expect(200);

      const list = await request(app.getHttpServer())
        .get(accountUrl('/wishlist'))
        .set(buyer())
        .expect(200);
      expect(list.body[0]).toMatchObject({
        pricePoisha: 250_000,
        priceAtAddPoisha: 300_000,
        droppedByPoisha: 50_000,
      });
    });

    it('never reports a price RISE as a drop', async () => {
      await request(app.getHttpServer())
        .patch(`/products/${productId}`)
        .set(auth())
        .send({ pricePoisha: 400_000 })
        .expect(200);

      const list = await request(app.getHttpServer())
        .get(accountUrl('/wishlist'))
        .set(buyer())
        .expect(200);
      expect(list.body[0].droppedByPoisha).toBe(0);
    });

    it('removes an item and stays empty', async () => {
      await request(app.getHttpServer())
        .delete(accountUrl(`/wishlist/${productId}`))
        .set(buyer())
        .expect(200);

      const list = await request(app.getHttpServer())
        .get(accountUrl('/wishlist'))
        .set(buyer())
        .expect(200);
      expect(list.body).toEqual([]);
    });
  });
});
