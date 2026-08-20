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
import {
  COURIER_PROVIDERS,
  CourierCredentials,
  CourierProvider,
  ParcelInput,
  PathaoCredentials,
} from '../courier/courier-provider.interface';
import { OrdersModule } from './orders.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/** Records calls instead of hitting Steadfast — no sandbox exists. */
class FakeCourier implements CourierProvider<CourierCredentials> {
  readonly name = 'steadfast' as const;
  calls: Array<{ creds: CourierCredentials; parcel: ParcelInput }> = [];
  failNext = false;

  async createParcel(creds: CourierCredentials, parcel: ParcelInput) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Steadfast booking failed: insufficient balance');
    }
    this.calls.push({ creds, parcel });
    return {
      consignmentId: `C-${this.calls.length}`,
      trackingCode: `TRK${this.calls.length}`,
      trackingUrl: `https://steadfast.com.bd/t/TRK${this.calls.length}`,
    };
  }

  async verifyCredentials(creds: CourierCredentials) {
    return creds.apiKey === 'good-key';
  }
}

class FakePathao implements CourierProvider<PathaoCredentials> {
  readonly name = 'pathao' as const;
  calls: Array<{ creds: PathaoCredentials; parcel: ParcelInput }> = [];

  async createParcel(creds: PathaoCredentials, parcel: ParcelInput) {
    if (!parcel.recipientCityId || !parcel.recipientZoneId) {
      throw new Error('Pathao needs the recipient city and zone');
    }
    this.calls.push({ creds, parcel });
    return {
      consignmentId: `P-${this.calls.length}`,
      trackingCode: `P-${this.calls.length}`,
      trackingUrl: `https://merchant.pathao.com/tracking?consignment_id=P-${this.calls.length}`,
    };
  }

  async verifyCredentials(creds: PathaoCredentials) {
    return creds.clientId === 'good-client';
  }

  async cities() {
    return [{ id: 1, name: 'Dhaka' }];
  }

  async zones(_creds: PathaoCredentials, cityId: number) {
    return cityId === 1 ? [{ id: 10, name: 'Mirpur' }] : [];
  }
}

describe('courier dispatch (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let fake: FakeCourier;
  let fakePathao: FakePathao;
  let token: string;
  let productId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  const makeOrder = async (over: Record<string, unknown> = {}) => {
    const res = await request(app.getHttpServer())
      .post('/orders')
      .set(auth())
      .send({
        buyerName: 'Rahim',
        buyerPhone: '01911111111',
        address: 'Mirpur 10, Dhaka',
        channel: 'courier',
        items: [{ productId, qty: 1 }],
        courierPoisha: 8000,
        ...over,
      })
      .expect(201);
    return res.body;
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    fake = new FakeCourier();
    fakePathao = new FakePathao();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        ShopModule,
        OrdersModule,
      ],
    })
      .overrideProvider(COURIER_PROVIDERS)
      .useValue({ steadfast: fake, pathao: fakePathao })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'courier@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Courier Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 289900, stock: 50 });
    productId = product.body.id;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  it('refuses to book before Steadfast keys are saved', async () => {
    const order = await makeOrder();
    const res = await request(app.getHttpServer())
      .post(`/orders/${order.id}/book-courier`)
      .set(auth())
      .expect(400);
    expect(res.body.message).toContain('not connected');
  });

  it('saves keys, reports connected, and the test endpoint verifies them', async () => {
    const updated = await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ steadfast: { apiKey: 'good-key', secretKey: 'good-secret' } })
      .expect(200);
    expect(updated.body.steadfastConnected).toBe(true);

    await request(app.getHttpServer())
      .post('/shops/me/courier-test')
      .set(auth())
      .expect(201);

    // Bad keys fail the check.
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ steadfast: { apiKey: 'bad-key', secretKey: 'x' } });
    await request(app.getHttpServer())
      .post('/shops/me/courier-test')
      .set(auth())
      .expect(400);
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ steadfast: { apiKey: 'good-key', secretKey: 'good-secret' } });
  });

  it('books a parcel: sends COD in taka, stores tracking, moves to shipped', async () => {
    const order = await makeOrder();
    const res = await request(app.getHttpServer())
      .post(`/orders/${order.id}/book-courier`)
      .set(auth())
      .expect(201);

    expect(res.body.status).toBe('shipped');
    expect(res.body.courierBooking.provider).toBe('steadfast');
    expect(res.body.courierBooking.trackingCode).toMatch(/^TRK/);
    expect(res.body.courierBooking.trackingUrl).toContain('steadfast.com.bd/t/');

    const call = fake.calls[fake.calls.length - 1];
    expect(call.creds.apiKey).toBe('good-key');
    expect(call.parcel.codAmountTaka).toBe((289900 + 8000) / 100); // poisha → taka
    expect(call.parcel.recipientPhone).toBe('01911111111');
    expect(call.parcel.note).toContain('Archer C6 x1');
  });

  it('never double-books the same order', async () => {
    const order = await makeOrder();
    await request(app.getHttpServer())
      .post(`/orders/${order.id}/book-courier`)
      .set(auth())
      .expect(201);
    const res = await request(app.getHttpServer())
      .post(`/orders/${order.id}/book-courier`)
      .set(auth())
      .expect(400);
    expect(res.body.message).toContain('already booked');
  });

  it('guards: pickup orders, missing address, terminal orders', async () => {
    const pickup = await makeOrder({ channel: 'pickup', address: undefined, courierPoisha: 0 });
    await request(app.getHttpServer())
      .post(`/orders/${pickup.id}/book-courier`)
      .set(auth())
      .expect(400);

    const noAddress = await makeOrder({ address: undefined });
    const res = await request(app.getHttpServer())
      .post(`/orders/${noAddress.id}/book-courier`)
      .set(auth())
      .expect(400);
    expect(res.body.message).toContain('no delivery address');

    const cancelled = await makeOrder();
    await request(app.getHttpServer())
      .patch(`/orders/${cancelled.id}`)
      .set(auth())
      .send({ status: 'cancelled' });
    await request(app.getHttpServer())
      .post(`/orders/${cancelled.id}/book-courier`)
      .set(auth())
      .expect(400);
  });

  it('a failed courier API call leaves the order untouched', async () => {
    const order = await makeOrder();
    fake.failNext = true;
    const res = await request(app.getHttpServer())
      .post(`/orders/${order.id}/book-courier`)
      .set(auth())
      .expect(400);
    expect(res.body.message).toContain('insufficient balance');

    const list = await request(app.getHttpServer()).get('/orders').set(auth());
    const same = list.body.find((o: { id: string }) => o.id === order.id);
    expect(same.status).toBe('pending');
    expect(same.courierBooking).toBeNull();
  });

  it('connects Pathao, lists cities/zones, and books with city+zone', async () => {
    const updated = await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({
        pathao: {
          clientId: 'good-client',
          clientSecret: 'sec',
          username: 'merchant@example.com',
          password: 'pw',
          storeId: 7,
        },
      })
      .expect(200);
    expect(updated.body.pathaoConnected).toBe(true);

    await request(app.getHttpServer())
      .post('/shops/me/courier-test')
      .set(auth())
      .send({ provider: 'pathao' })
      .expect(201);

    const cities = await request(app.getHttpServer())
      .get('/shops/me/pathao/cities')
      .set(auth())
      .expect(200);
    expect(cities.body).toEqual([{ id: 1, name: 'Dhaka' }]);

    const zones = await request(app.getHttpServer())
      .get('/shops/me/pathao/cities/1/zones')
      .set(auth())
      .expect(200);
    expect(zones.body).toEqual([{ id: 10, name: 'Mirpur' }]);

    const order = await makeOrder();
    // Missing city/zone → clean 400
    await request(app.getHttpServer())
      .post(`/orders/${order.id}/book-courier`)
      .set(auth())
      .send({ provider: 'pathao' })
      .expect(400);

    const res = await request(app.getHttpServer())
      .post(`/orders/${order.id}/book-courier`)
      .set(auth())
      .send({ provider: 'pathao', cityId: 1, zoneId: 10 })
      .expect(201);
    expect(res.body.status).toBe('shipped');
    expect(res.body.courierBooking.provider).toBe('pathao');
    expect(res.body.courierBooking.trackingUrl).toContain('merchant.pathao.com');

    const call = fakePathao.calls[fakePathao.calls.length - 1];
    expect(call.creds.storeId).toBe(7);
    expect(call.parcel.recipientCityId).toBe(1);
    expect(call.parcel.recipientZoneId).toBe(10);
  });
});