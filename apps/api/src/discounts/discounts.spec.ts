import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { PublicModule } from '../public/public.module';
import { DiscountsModule } from './discounts.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

const day = 24 * 60 * 60 * 1000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();

describe('discounts (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let ssdId: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'sale@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Sale Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    const ssd = await request(app.getHttpServer())
      .post('/products')
      .set({ Authorization: `Bearer ${token}` })
      .send({
        name: 'Samsung 980 500GB',
        category: 'ssd',
        condition: 'pre-owned',
        pricePoisha: 380000,
        stock: 3,
      });
    ssdId = ssd.body.id;

    await request(app.getHttpServer())
      .post('/products')
      .set({ Authorization: `Bearer ${token}` })
      .send({
        name: 'Archer C6 Router',
        category: 'router',
        condition: 'new',
        pricePoisha: 289900,
        stock: 5,
      });
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('a running percent campaign puts sale prices and the banner on the public page', async () => {
    await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({
        name: 'SSD অফার',
        type: 'percent',
        value: 10,
        categories: ['SSD'], // mixed case on purpose — normalized to lowercase
        startsAt: iso(-1),
        endsAt: iso(7),
        bannerText: 'SSD-তে ১০% ছাড়',
      })
      .expect(201);

    const page = await request(app.getHttpServer())
      .get('/public/shops/sale-shop')
      .expect(200);

    expect(page.body.shop.activeBanner).toBe('SSD-তে ১০% ছাড়');
    const ssd = page.body.products.find((p: { category: string }) => p.category === 'ssd');
    expect(ssd.salePricePoisha).toBe(342000); // 380000 - 10%
    expect(ssd.discountPercent).toBe(10);
    const router = page.body.products.find((p: { category: string }) => p.category === 'router');
    expect(router.salePricePoisha).toBeNull(); // out of scope
  });

  it('flat discounts and product-scoped campaigns pick the best price', async () => {
    // ৳500 flat off the specific SSD — better than the 10% campaign.
    await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({
        name: 'Flat combo',
        type: 'flat',
        value: 50000,
        productIds: [ssdId],
        startsAt: iso(-1),
        endsAt: iso(3),
      })
      .expect(201);

    const page = await request(app.getHttpServer()).get('/public/shops/sale-shop');
    const ssd = page.body.products.find((p: { category: string }) => p.category === 'ssd');
    expect(ssd.salePricePoisha).toBe(330000); // 380000 - 50000 beats -10%
    expect(ssd.discountPercent).toBe(13);
  });

  it('expired or deactivated campaigns stop applying', async () => {
    const list = await request(app.getHttpServer()).get('/discounts').set(auth());
    for (const c of list.body) {
      await request(app.getHttpServer())
        .patch(`/discounts/${c.id}`)
        .set(auth())
        .send({ active: false })
        .expect(200);
    }

    const page = await request(app.getHttpServer()).get('/public/shops/sale-shop');
    expect(page.body.shop.activeBanner).toBeNull();
    for (const p of page.body.products) expect(p.salePricePoisha).toBeNull();
  });

  it('rejects invalid campaigns', async () => {
    await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({ name: 'x', type: 'percent', value: 95, startsAt: iso(0), endsAt: iso(1) })
      .expect(400); // > 90%

    await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({ name: 'x', type: 'percent', value: 10, startsAt: iso(2), endsAt: iso(1) })
      .expect(400); // ends before it starts
  });

  it('campaigns are tenant-isolated', async () => {
    const other = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'other-sale@example.com',
      password: 'password123',
      shopNameBn: 'অন্য',
      shopNameEn: 'Other Sale Shop',
      contactPhone: '01800000000',
    });

    const list = await request(app.getHttpServer())
      .get('/discounts')
      .set({ Authorization: `Bearer ${other.body.token}` })
      .expect(200);
    expect(list.body).toHaveLength(0);
  });
});
