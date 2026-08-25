import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { ShopModule } from '../shop/shop.module';
import { PublicModule } from '../public/public.module';
import { OrdersModule } from '../orders/orders.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { CatalogueModule } from './catalogue.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/**
 * Two things every shop needs and no shop had: when it trades, and a way to
 * say "sold out for today" without pretending the stock is gone forever.
 */
describe('opening hours and sold-out-today (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let productId: string;
  const slug = 'hours-shop';

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());
  const storefront = () => http().get(`/public/shops/${slug}`);

  const setHours = (hours: Record<string, unknown>) =>
    http().patch('/shops/me').set(auth()).send({ hours });

  const allDays = (openMinute: number, closeMinute: number) =>
    Array.from({ length: 7 }, () => ({ closed: false, openMinute, closeMinute }));

  const order = (body: Record<string, unknown> = {}) =>
    http()
      .post(`/public/shops/${slug}/orders`)
      .send({
        productId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: '01711111111',
        channel: 'pickup',
        ...body,
      });

  const pause = (soldOut: boolean) =>
    http().patch(`/products/${productId}/sold-out-today`).set(auth()).send({ soldOut });

  beforeAll(async () => {
    process.env.PUBLIC_ORDER_RATE_LIMIT = '200';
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

    const signup = await http().post('/auth/signup').send({
      email: 'hours@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Hours Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    await http().patch('/shops/me').set(auth()).send({ slug }).expect(200);

    const product = await http()
      .post('/products')
      .set(auth())
      .send({
        name: 'Archer C6',
        category: 'router',
        condition: 'new',
        pricePoisha: 300000,
        stock: 10,
      })
      .expect(201);
    productId = product.body.id;
  });

  afterAll(async () => {
    delete process.env.PUBLIC_ORDER_RATE_LIMIT;
    await app.close();
    await mongod.stop();
  });

  describe('a shop that never touched hours', () => {
    it('reads as open, so nothing changes for existing shops', async () => {
      const res = await storefront().expect(200);
      expect(res.body.shop.hours).toMatchObject({ enabled: false, open: true });
    });

    it('takes orders at any hour', async () => {
      await order({ buyerPhone: '01722222222' }).expect(201);
    });
  });

  describe('hours that are set but permissive', () => {
    it('accepts a full week of hours', async () => {
      await setHours({
        enabled: true,
        days: allDays(0, 1439),
        acceptOrdersWhenClosed: true,
      }).expect(200);
      const res = await storefront().expect(200);
      expect(res.body.shop.hours.enabled).toBe(true);
    });

    it('rejects a week that is not seven days', async () => {
      await setHours({ enabled: true, days: allDays(0, 1439).slice(0, 3) }).expect(400);
    });

    it('rejects a minute outside the day', async () => {
      await setHours({
        enabled: true,
        days: Array.from({ length: 7 }, () => ({ closed: false, openMinute: 0, closeMinute: 5000 })),
      }).expect(400);
    });

    it('keeps the days when only the flag is toggled', async () => {
      await setHours({ enabled: true, days: allDays(9 * 60, 17 * 60) }).expect(200);
      await setHours({ acceptOrdersWhenClosed: false }).expect(200);
      const me = await http().get('/shops/me').set(auth()).expect(200);
      expect(me.body.hours.days[0].openMinute).toBe(9 * 60);
      expect(me.body.hours.acceptOrdersWhenClosed).toBe(false);
    });
  });

  describe('a shop that is shut right now', () => {
    /** Mark every day closed — whatever the clock says, the shop is shut. */
    const closeForever = (acceptOrdersWhenClosed: boolean) =>
      setHours({
        enabled: true,
        days: Array.from({ length: 7 }, () => ({ closed: true, openMinute: 0, closeMinute: 0 })),
        acceptOrdersWhenClosed,
      });

    it('tells buyers it is closed', async () => {
      await closeForever(true).expect(200);
      const res = await storefront().expect(200);
      expect(res.body.shop.hours.open).toBe(false);
      expect(res.body.shop.hours.opensAt).not.toBeNull();
    });

    it('still takes orders when the seller allows it', async () => {
      await closeForever(true).expect(200);
      await order({ buyerPhone: '01733333333' }).expect(201);
    });

    it('refuses orders when the seller does not', async () => {
      await closeForever(false).expect(200);
      const res = await order({ buyerPhone: '01744444444' }).expect(400);
      expect(JSON.stringify(res.body)).toContain('বন্ধ');
    });

    it('takes them again once hours are turned off', async () => {
      await setHours({ enabled: false }).expect(200);
      await order({ buyerPhone: '01755555555' }).expect(201);
    });
  });

  describe('sold out for today', () => {
    afterEach(async () => {
      await pause(false);
    });

    it('marks the product unavailable on the storefront', async () => {
      await pause(true).expect(200);
      const res = await storefront().expect(200);
      const p = res.body.products.find((x: { id: string }) => x.id === productId);
      expect(p.soldOutToday).toBe(true);
      expect(p.inStock).toBe(false);
    });

    it('refuses the order in Bengali, saying it is back tomorrow', async () => {
      await pause(true).expect(200);
      const res = await order({ buyerPhone: '01766666666' }).expect(400);
      expect(JSON.stringify(res.body)).toContain('কাল');
    });

    it('does not touch the real stock — it is a pause, not a sale', async () => {
      await pause(true).expect(200);
      const p = await http().get(`/products/${productId}`).set(auth()).expect(200);
      expect(p.body.stock).toBe(10);
    });

    it('comes back the moment the seller resumes it', async () => {
      await pause(true).expect(200);
      await pause(false).expect(200);
      const res = await storefront().expect(200);
      const p = res.body.products.find((x: { id: string }) => x.id === productId);
      expect(p.soldOutToday).toBe(false);
      expect(p.inStock).toBe(true);
      await order({ buyerPhone: '01777777777' }).expect(201);
    });

    it('expires on its own — the seller never has to undo it', async () => {
      await pause(true).expect(200);
      const p = await http().get(`/products/${productId}`).set(auth()).expect(200);
      const until = new Date(p.body.soldOutUntil).getTime();
      // Within the next 24 hours, and in the future — the shop's midnight.
      expect(until).toBeGreaterThan(Date.now());
      expect(until).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60_000);
    });

    it('beats pre-order — a paused product takes no orders of any kind', async () => {
      await http()
        .patch(`/products/${productId}`)
        .set(auth())
        .send({ stock: 0, preOrderEnabled: true })
        .expect(200);
      await pause(true).expect(200);

      const res = await storefront().expect(200);
      const p = res.body.products.find((x: { id: string }) => x.id === productId);
      expect(p.preOrder).toBeNull();
      await order({ buyerPhone: '01788888888' }).expect(400);

      await http().patch(`/products/${productId}`).set(auth()).send({ stock: 10, preOrderEnabled: false });
    });

    it('is refused on another shop\'s product', async () => {
      const other = await http().post('/auth/signup').send({
        email: 'hours-other@example.com',
        password: 'password123',
        shopNameBn: 'অন্য',
        shopNameEn: 'Other',
        contactPhone: '01799999999',
      });
      await http()
        .patch(`/products/${productId}/sold-out-today`)
        .set({ Authorization: `Bearer ${other.body.token}` })
        .send({ soldOut: true })
        .expect(404);
    });
  });
});
