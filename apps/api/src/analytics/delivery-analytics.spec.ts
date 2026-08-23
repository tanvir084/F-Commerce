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
import { OrdersModule } from '../orders/orders.module';
import { BD_DISTRICTS, areaForDistrict, fullAddress } from '../common/bd-geo';
import { AnalyticsModule } from './analytics.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

describe('bd-geo', () => {
  it('has the 64 districts and only Dhaka is inside-Dhaka', () => {
    expect(BD_DISTRICTS).toHaveLength(64);
    expect(new Set(BD_DISTRICTS).size).toBe(64);
    expect(areaForDistrict('Dhaka')).toBe('inside');
    expect(areaForDistrict('Gazipur')).toBe('outside'); // greater Dhaka is still outside
    expect(areaForDistrict('Chattogram')).toBe('outside');
  });

  it('composes a printable address and skips blanks', () => {
    expect(fullAddress({ address: 'House 12, Road 3', thana: 'Panchlaish', district: 'Chattogram' }))
      .toBe('House 12, Road 3, Panchlaish, Chattogram');
    expect(fullAddress({ address: 'Old freeform only' })).toBe('Old freeform only');
    expect(fullAddress({ address: '  ', thana: null, district: 'Sylhet' })).toBe('Sylhet');
  });
});

/**
 * Delivery success analytics: the seller's own status changes become a
 * per-courier and per-district picture of where parcels come back.
 */
describe('delivery analytics (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let productId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const slug = 'delivery-shop';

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
        AnalyticsModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'delivery@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Delivery Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ courierFees: { insideDhakaPoisha: 8000, outsideDhakaPoisha: 15000 } })
      .expect(200);

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'Archer C6', category: 'router', condition: 'new', pricePoisha: 289900, stock: 100 })
      .expect(201);
    productId = product.body.id;
  });

  afterAll(async () => {
    delete process.env.PUBLIC_ORDER_RATE_LIMIT;
    await app.close();
    await mongod.stop();
  });

  /** Storefront order with a structured address; returns the order id. */
  async function storefrontOrder(phone: string, district: string, thana: string) {
    const res = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({
        productId,
        qty: 1,
        buyerName: 'Rahim',
        buyerPhone: phone,
        channel: 'courier',
        address: 'House 5, Road 2',
        district,
        thana,
      })
      .expect(201);
    return res.body as { orderId: string; courierPoisha: number };
  }

  /** Confirm, hand to a courier, then settle the outcome. */
  async function settle(orderId: string, courier: string, outcome: 'delivered' | 'returned') {
    await request(app.getHttpServer()).patch(`/orders/${orderId}`).set(auth()).send({ status: 'pending' }).expect(200);
    await request(app.getHttpServer()).patch(`/orders/${orderId}`).set(auth()).send({ status: 'shipped', courier }).expect(200);
    await request(app.getHttpServer()).patch(`/orders/${orderId}`).set(auth()).send({ status: outcome }).expect(200);
  }

  it('derives the courier fee from the district, not a buyer-chosen toggle', async () => {
    const dhaka = await storefrontOrder('01911111111', 'Dhaka', 'Mirpur');
    const ctg = await storefrontOrder('01911111112', 'Chattogram', 'Panchlaish');
    expect(dhaka.courierPoisha).toBe(8000);
    expect(ctg.courierPoisha).toBe(15000);
  });

  it('rejects a district that is not one of the 64', async () => {
    await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({
        productId, qty: 1, buyerName: 'Rahim', buyerPhone: '01911111113',
        channel: 'courier', address: 'x', district: 'Atlantis', thana: 'y',
      })
      .expect(400);
  });

  it('keeps an older client working: inside/outside toggle still sets the fee when no district is sent', async () => {
    const res = await request(app.getHttpServer())
      .post(`/public/shops/${slug}/orders`)
      .send({
        productId, qty: 1, buyerName: 'Rahim', buyerPhone: '01911111114',
        channel: 'courier', address: 'Somewhere far', area: 'outside',
      })
      .expect(201);
    expect(res.body.courierPoisha).toBe(15000);
  });

  it('shows the structured place and the carrier on the seller view', async () => {
    const { orderId } = await storefrontOrder('01911111115', 'Sylhet', 'Zindabazar');
    await request(app.getHttpServer()).patch(`/orders/${orderId}`).set(auth()).send({ status: 'pending' }).expect(200);
    const res = await request(app.getHttpServer())
      .patch(`/orders/${orderId}`).set(auth()).send({ status: 'shipped', courier: 'RedX' }).expect(200);
    expect(res.body).toMatchObject({ district: 'Sylhet', thana: 'Zindabazar', courier: 'RedX' });
  });

  it('reports success per courier and per district, and what returns cost', async () => {
    // Pathao: 3 delivered, 1 returned (all Chattogram). Steadfast: 1 delivered, 2 returned (Dhaka).
    const p1 = await storefrontOrder('01922222221', 'Chattogram', 'Halishahar');
    const p2 = await storefrontOrder('01922222222', 'Chattogram', 'Agrabad');
    const p3 = await storefrontOrder('01922222223', 'Chattogram', 'Pahartali');
    const p4 = await storefrontOrder('01922222224', 'Chattogram', 'Kotwali');
    const s1 = await storefrontOrder('01922222225', 'Dhaka', 'Uttara');
    const s2 = await storefrontOrder('01922222226', 'Dhaka', 'Banani');
    const s3 = await storefrontOrder('01922222227', 'Dhaka', 'Dhanmondi');
    await settle(p1.orderId, 'Pathao', 'delivered');
    await settle(p2.orderId, 'pathao', 'delivered'); // case differs — same courier
    await settle(p3.orderId, 'Pathao', 'delivered');
    await settle(p4.orderId, 'Pathao', 'returned');
    await settle(s1.orderId, 'Steadfast', 'delivered');
    await settle(s2.orderId, 'Steadfast', 'returned');
    await settle(s3.orderId, 'Steadfast', 'returned');
    // Still in flight — must not count either way.
    const inflight = await storefrontOrder('01922222228', 'Dhaka', 'Gulshan');
    await request(app.getHttpServer()).patch(`/orders/${inflight.orderId}`).set(auth()).send({ status: 'pending' }).expect(200);

    const res = await request(app.getHttpServer()).get('/analytics/summary').set(auth()).expect(200);
    const d = res.body.delivery;

    const pathao = d.byCourier.find((c: { key: string }) => c.key === 'pathao');
    const steadfast = d.byCourier.find((c: { key: string }) => c.key === 'steadfast');
    expect(pathao).toMatchObject({ delivered: 3, returned: 1, total: 4, successPercent: 75 });
    expect(steadfast).toMatchObject({ delivered: 1, returned: 2, total: 3, successPercent: 33 });
    // RedX from the earlier test shipped but never settled — not in the table.
    expect(d.byCourier.find((c: { key: string }) => c.key === 'redx')).toBeUndefined();

    const ctg = d.byDistrict.find((c: { key: string }) => c.key === 'Chattogram');
    const dhaka = d.byDistrict.find((c: { key: string }) => c.key === 'Dhaka');
    expect(ctg).toMatchObject({ delivered: 3, returned: 1, successPercent: 75 });
    expect(dhaka).toMatchObject({ delivered: 1, returned: 2, successPercent: 33 });

    // 3 returns: one outside-Dhaka (৳150 ×2) + two inside (৳80 ×2 each) = ৳620.
    expect(d.returned).toBe(3);
    expect(d.rtoCostPoisha).toBe(15000 * 2 + 8000 * 2 * 2);
    expect(d.decided).toBe(7);
    expect(d.successPercent).toBe(57); // 4 of 7
  });
});
