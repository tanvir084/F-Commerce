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
import { SMS_PROVIDER, SmsProvider } from '../customers/sms.interface';
import {
  EXTERNAL_FRAUD_PROVIDER,
  ExternalFraudProvider,
  ExternalFraudReport,
} from '../fraud/fraud-provider.interface';
import { OrdersModule } from './orders.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/** Captures every SMS so the test can read the code the buyer would get. */
class CapturingSms implements SmsProvider {
  readonly name = 'capture';
  readonly sent: Array<{ phone: string; message: string }> = [];
  send(phone: string, message: string): Promise<boolean> {
    this.sent.push({ phone, message });
    return Promise.resolve(true);
  }
  lastCodeFor(phone: string): string {
    const msg = [...this.sent].reverse().find((m) => m.phone === phone)?.message ?? '';
    return msg.match(/\d{6}/)?.[0] ?? '';
  }
}

/** A cross-courier report we control per phone. */
class FakeFraud implements ExternalFraudProvider {
  readonly name = 'fake-couriers';
  readonly reports = new Map<string, ExternalFraudReport | null>();
  check(phone: string): Promise<ExternalFraudReport | null> {
    return Promise.resolve(this.reports.get(phone) ?? null);
  }
}

const orderBody = (productId: string, phone: string) => ({
  productId,
  qty: 1,
  buyerName: 'Rahim',
  buyerPhone: phone,
  channel: 'pickup',
});

/**
 * RTO shield: risky phones prove intent (SMS code / advance) before the
 * seller books a courier; everyone else feels nothing.
 */
describe('RTO shield (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let productId: string;
  const sms = new CapturingSms();
  const fraud = new FakeFraud();

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const slug = 'shield-shop';
  const post = (path: string) => request(app.getHttpServer()).post(`/public/shops/${slug}${path}`);

  beforeAll(async () => {
    // This suite places more orders than the public 5/min bucket allows;
    // the guard reads the ceiling at construction, so raise it before init
    // and put it back so the rate-limit spec keeps its own assumption.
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
    })
      .overrideProvider(SMS_PROVIDER)
      .useValue(sms)
      .overrideProvider(EXTERNAL_FRAUD_PROVIDER)
      .useValue(fraud)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'shield@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Shield Shop',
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

  it('is off by default: a first-time buyer is never asked anything', async () => {
    const res = await post('/orders').send(orderBody(productId, '01911111111')).expect(201);
    expect(res.body.verification).toBeNull();
    expect(sms.sent).toHaveLength(0);
  });

  it('refuses a rule that is enabled but asks for nothing', async () => {
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ rtoShield: { enabled: true, applyTo: 'high', requireOtp: false, advancePoisha: 0 } })
      .expect(400);
  });

  describe('with OTP required for high-risk phones', () => {
    beforeAll(async () => {
      await request(app.getHttpServer())
        .patch('/shops/me')
        .set(auth())
        .send({ rtoShield: { enabled: true, applyTo: 'high', requireOtp: true, advancePoisha: 0 } })
        .expect(200);
    });

    it('still lets a clean phone through untouched', async () => {
      const res = await post('/orders').send(orderBody(productId, '01922222222')).expect(201);
      expect(res.body.verification).toBeNull();
    });

    it('flags a serial refuser on their FIRST order here, via the cross-courier report', async () => {
      // Never ordered from this shop — but six of eight parcels elsewhere came back.
      fraud.reports.set('01933333333', {
        provider: 'fake-couriers',
        totalParcels: 8,
        delivered: 2,
        returned: 6,
      });

      const res = await post('/orders').send(orderBody(productId, '01933333333')).expect(201);
      expect(res.body.verification).toEqual({ otpRequired: true, advanceRequiredPoisha: 0 });
      // The buyer is never told why.
      expect(JSON.stringify(res.body)).not.toContain('returned');
      expect(sms.lastCodeFor('01933333333')).toMatch(/^\d{6}$/);

      // The seller sees the reason and the pending state.
      const list = await request(app.getHttpServer()).get('/orders?status=requested').set(auth()).expect(200);
      const order = list.body.find((o: { id: string }) => o.id === res.body.orderId);
      expect(order.verification.verified).toBe(false);
      expect(order.verification.risk).toBe('high');
      expect(order.verification.reasons.join(' ')).toContain('6 of 8 parcels returned');
    });

    it('wrong code is rejected, right code verifies, and the phone must match', async () => {
      const phone = '01933333333';
      const res = await post('/orders').send(orderBody(productId, phone)).expect(201);
      const { orderId } = res.body;
      const code = sms.lastCodeFor(phone);

      await post(`/orders/${orderId}/verify-otp`).send({ phone, code: '000000' }).expect(401);
      // Someone who knows the order id but not the phone gets nothing.
      await post(`/orders/${orderId}/verify-otp`).send({ phone: '01944444444', code }).expect(404);

      const ok = await post(`/orders/${orderId}/verify-otp`).send({ phone, code }).expect(201);
      expect(ok.body.verified).toBe(true);

      const list = await request(app.getHttpServer()).get('/orders?status=requested').set(auth()).expect(200);
      const order = list.body.find((o: { id: string }) => o.id === orderId);
      expect(order.verification.verified).toBe(true);
      expect(order.verification.otpVerifiedAt).not.toBeNull();
    });

    it('never blocks the seller: an unverified request can still be confirmed after a call', async () => {
      const phone = '01933333333';
      const res = await post('/orders').send(orderBody(productId, phone)).expect(201);
      await request(app.getHttpServer())
        .patch(`/orders/${res.body.orderId}`)
        .set(auth())
        .send({ status: 'pending' })
        .expect(200);
    });

    it('a fraud-provider outage degrades to local history, not to a blocked buyer', async () => {
      const broken: ExternalFraudProvider = {
        name: 'broken',
        check: () => Promise.reject(new Error('timeout')),
      };
      const spy = jest.spyOn(fraud, 'check').mockImplementation(broken.check);
      const res = await post('/orders').send(orderBody(productId, '01955555555')).expect(201);
      expect(res.body.verification).toBeNull();
      spy.mockRestore();
    });
  });

  describe('advance requirement and "every order" mode', () => {
    beforeAll(async () => {
      await request(app.getHttpServer())
        .patch('/shops/me')
        .set(auth())
        .send({ rtoShield: { enabled: true, applyTo: 'all', requireOtp: false, advancePoisha: 20000 } })
        .expect(200);
    });

    it('asks every buyer for the advance and records the claim', async () => {
      const phone = '01966666666';
      const res = await post('/orders').send(orderBody(productId, phone)).expect(201);
      expect(res.body.verification).toEqual({ otpRequired: false, advanceRequiredPoisha: 20000 });

      await post(`/orders/${res.body.orderId}/advance`)
        .send({ phone, method: 'bkash', trxId: 'abc' })
        .expect(400); // too short to be a real trxID

      const ok = await post(`/orders/${res.body.orderId}/advance`)
        .send({ phone, method: 'bkash', trxId: '9f2k7x1q' })
        .expect(201);
      expect(ok.body.verified).toBe(true);
      expect(ok.body.advanceClaimed).toBe(true);

      const list = await request(app.getHttpServer()).get('/orders?status=requested').set(auth()).expect(200);
      const order = list.body.find((o: { id: string }) => o.id === res.body.orderId);
      expect(order.verification.advanceClaim).toMatchObject({ method: 'bkash', trxId: '9F2K7X1Q' });
    });
  });

  it('disabling the rule stops it entirely', async () => {
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ rtoShield: null })
      .expect(200);
    const res = await post('/orders').send(orderBody(productId, '01933333333')).expect(201);
    expect(res.body.verification).toBeNull();
  });
});
