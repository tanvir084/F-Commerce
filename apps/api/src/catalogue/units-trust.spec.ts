import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { ShopModule } from '../shop/shop.module';
import { PublicModule } from '../public/public.module';
import { CatalogueModule } from './catalogue.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

// 1x1 transparent PNG.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/** Trust-layer upgrades: per-unit warranty override, serials, unit photos. */
describe('used-unit trust fields (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let uploadDir: string;
  let token: string;
  let productId: string;
  let unitId: string;
  let publicSlug: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    uploadDir = await mkdtemp(join(tmpdir(), 'fc-unit-uploads-'));
    process.env.UPLOAD_DIR = uploadDir;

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

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'units-trust@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Unit Trust Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;

    // Combo product with a 3-month default warranty.
    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'i5-6500 + H110M + 8GB DDR4 Combo',
        category: 'combo',
        condition: 'pre-owned',
        pricePoisha: 890000,
        stock: 1,
        warrantyMonths: 3,
      });
    productId = product.body.id;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
    await rm(uploadDir, { recursive: true, force: true });
  });

  it('creates a unit with a warranty override and per-component serials', async () => {
    const res = await request(app.getHttpServer())
      .post(`/products/${productId}/units`)
      .set(auth())
      .send({
        healthPercent: 97,
        grade: 'A',
        warrantyStart: '2026-08-01',
        warrantyOverride: { value: 10, unit: 'days' },
        serials: [
          { label: 'CPU', value: 'X6500-1122' },
          { label: 'Motherboard', value: 'H110M-3344' },
          { value: 'RAM-5566' },
        ],
      })
      .expect(201);

    unitId = res.body.id;
    publicSlug = res.body.publicSlug;
    expect(res.body.warrantyOverride).toEqual({ value: 10, unit: 'days' });
    expect(res.body.serials).toEqual([
      { label: 'CPU', value: 'X6500-1122' },
      { label: 'Motherboard', value: 'H110M-3344' },
      { label: '', value: 'RAM-5566' },
    ]);
    expect(res.body.images).toEqual([]);
  });

  it('verification page uses the override (10 days, not the product 3 months)', async () => {
    const res = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);

    expect(res.body.unit.warranty).toEqual({ value: 10, unit: 'days' });
    expect(res.body.unit.warrantyEnd).toBe(new Date('2026-08-11').toISOString());
    expect(res.body.unit.serials).toHaveLength(3);
    expect(res.body.product.warrantyMonths).toBe(3); // default still shown as product info
  });

  it('supports year-based overrides too', async () => {
    await request(app.getHttpServer())
      .patch(`/units/${unitId}`)
      .set(auth())
      .send({ warrantyOverride: { value: 1, unit: 'years' } })
      .expect(200);
    const res = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);
    expect(res.body.unit.warrantyEnd).toBe(new Date('2027-08-01').toISOString());
  });

  it('clearing the override falls back to the product default', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/units/${unitId}`)
      .set(auth())
      .send({ warrantyOverride: null })
      .expect(200);
    expect(res.body.warrantyOverride).toBeNull();

    const verify = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);
    expect(verify.body.unit.warranty).toEqual({ value: 3, unit: 'months' });
    expect(verify.body.unit.warrantyEnd).toBe(new Date('2026-11-01').toISOString());
  });

  it('uploads a unit photo, shows it publicly, then removes it', async () => {
    const res = await request(app.getHttpServer())
      .post(`/units/${unitId}/images`)
      .set(auth())
      .attach('file', TINY_PNG, { filename: 'unit.png', contentType: 'image/png' })
      .expect(201);
    expect(res.body.images).toHaveLength(1);
    const { key, url } = res.body.images[0];
    expect(url).toContain(`/uploads/${key}`);

    const verify = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);
    expect(verify.body.unit.images).toEqual([url]);

    const removed = await request(app.getHttpServer())
      .delete(`/units/${unitId}/images?key=${encodeURIComponent(key)}`)
      .set(auth())
      .expect(200);
    expect(removed.body.images).toEqual([]);
  });

  it('rejects non-image uploads and out-of-range overrides', async () => {
    await request(app.getHttpServer())
      .post(`/units/${unitId}/images`)
      .set(auth())
      .attach('file', Buffer.from('plain text'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/units/${unitId}`)
      .set(auth())
      .send({ warrantyOverride: { value: 10, unit: 'weeks' } })
      .expect(400);
  });

  it('verification page shows default warranty-void rules, editable per shop', async () => {
    const before = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);
    expect(before.body.warrantyExclusions.length).toBeGreaterThan(0);
    expect(before.body.warrantyExclusions.join(' ')).toContain('Physical damage');

    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ warrantyExclusions: ['পানি লাগলে warranty নাই'] })
      .expect(200);

    const after = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);
    expect(after.body.warrantyExclusions).toEqual(['পানি লাগলে warranty নাই']);

    // Clearing every rule hides the block entirely.
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ warrantyExclusions: [] })
      .expect(200);
    const cleared = await request(app.getHttpServer())
      .get(`/public/verify/${publicSlug}`)
      .expect(200);
    expect(cleared.body.warrantyExclusions).toEqual([]);
  });

  it('stores a product warranty in days and shows it on the verification page', async () => {
    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({
        name: 'Refurb PSU',
        category: 'psu',
        condition: 'pre-owned',
        pricePoisha: 250000,
        stock: 1,
        warrantyMonths: 15,
        warrantyUnit: 'days',
      })
      .expect(201);
    expect(product.body.warrantyUnit).toBe('days');

    const unit = await request(app.getHttpServer())
      .post(`/products/${product.body.id}/units`)
      .set(auth())
      .send({ healthPercent: 90, grade: 'B', warrantyStart: '2026-08-01' })
      .expect(201);

    const verify = await request(app.getHttpServer())
      .get(`/public/verify/${unit.body.publicSlug}`)
      .expect(200);
    // No per-unit override, so the product's own 15 days applies.
    expect(verify.body.unit.warranty).toEqual({ value: 15, unit: 'days' });
    expect(verify.body.unit.warrantyEnd).toBe(new Date('2026-08-16').toISOString());
  });
});