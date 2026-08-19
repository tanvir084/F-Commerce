import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { ShopModule } from '../shop/shop.module';
import { PublicModule } from './public.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

describe('public storefront endpoints (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let publicSlug: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        ShopModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    // Seller sets up a shop with a product and one graded unit.
    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'seller@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Tech Mohol',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    const auth = { Authorization: `Bearer ${token}` };

    await request(app.getHttpServer()).patch('/shops/me').set(auth).send({
      pickupPoint: 'GEC Circle, Chattogram',
      courierFees: { insideDhakaPoisha: 8000, outsideDhakaPoisha: 15000 },
      pickupDiscountRules: 'Pickup discount on SSDs',
    });

    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth)
      .send({
        name: 'Samsung 980 500GB NVMe',
        category: 'SSD',
        condition: 'pre-owned',
        pricePoisha: 380000,
        stock: 1,
        warrantyMonths: 3,
      });

    const unit = await request(app.getHttpServer())
      .post(`/products/${product.body.id}/units`)
      .set(auth)
      .send({
        healthPercent: 98,
        grade: 'A',
        testNotes: 'CrystalDiskInfo 98%',
        warrantyStart: '2026-08-01',
      });
    publicSlug = unit.body.publicSlug;

    // A soft-deleted product must not appear publicly.
    const deleted = await request(app.getHttpServer())
      .post('/products')
      .set(auth)
      .send({ name: 'Gone', category: 'ram', condition: 'new', pricePoisha: 100 });
    await request(app.getHttpServer())
      .delete(`/products/${deleted.body.id}`)
      .set(auth);
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  it('serves the shop page without auth, hiding exact stock', async () => {
    const res = await request(app.getHttpServer())
      .get('/public/shops/tech-mohol')
      .expect(200);

    expect(res.body.shop.name.bn).toBe('টেক মহল');
    expect(res.body.shop.courierFees.insideDhakaPoisha).toBe(8000);
    expect(res.body.products).toHaveLength(1); // deleted product hidden
    expect(res.body.products[0].inStock).toBe(true);
    expect(res.body.products[0].stock).toBeUndefined();
  });

  it('404s for an unknown shop slug', async () => {
    await request(app.getHttpServer()).get('/public/shops/nope').expect(404);
  });

  it('serves the verification page with computed warranty end', async () => {
    const res = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);

    expect(res.body.unit.healthPercent).toBe(98);
    expect(res.body.unit.grade).toBe('A');
    expect(res.body.unit.warrantyStart).toContain('2026-08-01');
    expect(res.body.unit.warrantyEnd).toContain('2026-11-01');
    expect(res.body.product.name).toBe('Samsung 980 500GB NVMe');
    expect(res.body.shop.slug).toBe('tech-mohol');
  });

  it('404s for an unknown verification slug', async () => {
    await request(app.getHttpServer())
      .get('/public/verify/AAAAAAAAA')
      .expect(404);
  });

  it('lists shop slugs for the sitemap', async () => {
    const res = await request(app.getHttpServer()).get('/public/shops').expect(200);
    expect(res.body).toEqual([
      expect.objectContaining({ slug: 'tech-mohol' }),
    ]);
  });

  it('shop settings round-trip via /shops/me', async () => {
    const res = await request(app.getHttpServer())
      .get('/shops/me')
      .set({ Authorization: `Bearer ${token}` })
      .expect(200);
    expect(res.body.pickupPoint).toBe('GEC Circle, Chattogram');
    expect(res.body.slug).toBe('tech-mohol');
    // Default theme is served even before the shop ever saved one.
    expect(res.body.theme.preset).toBe('navy');
    expect(res.body.theme.sections).toHaveLength(4);
  });

  it('saves a theme and exposes it on the public shop page', async () => {
    const theme = {
      preset: 'emerald',
      accent: '#34d399',
      cardStyle: 'list',
      cardOptions: {
        warranty: true,
        conditionBadge: true,
        stockStatus: true,
        specsPreview: true,
      },
      sections: [
        { key: 'categories', visible: true },
        { key: 'products', visible: true },
        { key: 'delivery', visible: true },
        { key: 'trust', visible: false },
      ],
    };

    const saved = await request(app.getHttpServer())
      .patch('/shops/me')
      .set({ Authorization: `Bearer ${token}` })
      .send({ theme })
      .expect(200);
    expect(saved.body.theme.preset).toBe('emerald');
    expect(saved.body.theme.sections[0].key).toBe('categories');

    const publicPage = await request(app.getHttpServer())
      .get('/public/shops/tech-mohol')
      .expect(200);
    expect(publicPage.body.shop.theme.preset).toBe('emerald');
    expect(publicPage.body.shop.theme.cardStyle).toBe('list');
    // delivery moved below products — order preserved.
    expect(publicPage.body.shop.theme.sections.map((s: { key: string }) => s.key)).toEqual([
      'categories',
      'products',
      'delivery',
      'trust',
    ]);
  });

  it('rejects an invalid theme preset with 400', async () => {
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set({ Authorization: `Bearer ${token}` })
      .send({ theme: { preset: 'neon', cardStyle: 'grid', cardOptions: {}, sections: [] } })
      .expect(400);
  });
});
