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
import { CatalogueModule } from './catalogue.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

// 1x1 transparent PNG.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('catalogue (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let uploadDir: string;
  let token: string;
  let otherToken: string;

  const signup = (email: string, shopNameEn: string) =>
    request(app.getHttpServer()).post('/auth/signup').send({
      email,
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn,
      contactPhone: '01700000000',
    });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    uploadDir = await mkdtemp(join(tmpdir(), 'fc-uploads-'));
    process.env.UPLOAD_DIR = uploadDir;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    token = (await signup('a@example.com', 'Shop A')).body.token;
    otherToken = (await signup('b@example.com', 'Shop B')).body.token;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
    await rm(uploadDir, { recursive: true, force: true });
  });

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  let productId: string;

  it('rejects catalogue access without a token', async () => {
    await request(app.getHttpServer()).get('/products').expect(401);
  });

  it('creates a product with specs', async () => {
    const res = await request(app.getHttpServer())
      .post('/products')
      .set(auth(token))
      .send({
        name: 'HP EliteDesk 800 G3 Mini',
        category: 'Mini PC',
        condition: 'pre-owned',
        pricePoisha: 1650000,
        stock: 2,
        warrantyMonths: 3,
        specs: [
          { label: 'CPU', value: 'i5-6500T' },
          { label: 'RAM', value: '8GB DDR4' },
        ],
      })
      .expect(201);

    productId = res.body.id;
    expect(res.body.category).toBe('mini pc');
    expect(res.body.specs).toHaveLength(2);
  });

  it('rejects invalid payloads (float price, bad condition)', async () => {
    await request(app.getHttpServer())
      .post('/products')
      .set(auth(token))
      .send({ name: 'X', category: 'ssd', condition: 'new', pricePoisha: 99.5 })
      .expect(400);

    await request(app.getHttpServer())
      .post('/products')
      .set(auth(token))
      .send({ name: 'X', category: 'ssd', condition: 'refurb', pricePoisha: 100 })
      .expect(400);
  });

  it('lists with condition filter and name search', async () => {
    await request(app.getHttpServer())
      .post('/products')
      .set(auth(token))
      .send({
        name: 'TP-Link Archer C6',
        category: 'Router',
        condition: 'new',
        pricePoisha: 289900,
      })
      .expect(201);

    const all = await request(app.getHttpServer())
      .get('/products')
      .set(auth(token))
      .expect(200);
    expect(all.body).toHaveLength(2);

    const preOwned = await request(app.getHttpServer())
      .get('/products?condition=pre-owned')
      .set(auth(token))
      .expect(200);
    expect(preOwned.body).toHaveLength(1);
    expect(preOwned.body[0].name).toBe('HP EliteDesk 800 G3 Mini');

    const searched = await request(app.getHttpServer())
      .get('/products?search=archer')
      .set(auth(token))
      .expect(200);
    expect(searched.body).toHaveLength(1);
    expect(searched.body[0].name).toBe('TP-Link Archer C6');
  });

  it('updates a product', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/products/${productId}`)
      .set(auth(token))
      .send({ pricePoisha: 1600000, stock: 1 })
      .expect(200);
    expect(res.body.pricePoisha).toBe(1600000);
  });

  it('uploads and removes an image', async () => {
    const uploaded = await request(app.getHttpServer())
      .post(`/products/${productId}/images`)
      .set(auth(token))
      .attach('file', TINY_PNG, { filename: 'unit.png', contentType: 'image/png' })
      .expect(201);

    expect(uploaded.body.images).toHaveLength(1);
    const { key, url } = uploaded.body.images[0];
    expect(url).toContain(`/uploads/${key}`);

    const removed = await request(app.getHttpServer())
      .delete(`/products/${productId}/images?key=${encodeURIComponent(key)}`)
      .set(auth(token))
      .expect(200);
    expect(removed.body.images).toHaveLength(0);
  });

  it('rejects non-image uploads', async () => {
    await request(app.getHttpServer())
      .post(`/products/${productId}/images`)
      .set(auth(token))
      .attach('file', Buffer.from('plain text'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(400);
  });

  it('manages used units under a product', async () => {
    const created = await request(app.getHttpServer())
      .post(`/products/${productId}/units`)
      .set(auth(token))
      .send({
        healthPercent: 95,
        grade: 'A',
        testNotes: '24h burn-in OK',
        warrantyStart: '2026-08-01',
      })
      .expect(201);

    const unitId = created.body.id;
    expect(created.body.publicSlug).toMatch(/^[A-Za-z0-9_-]{9}$/);

    const detail = await request(app.getHttpServer())
      .get(`/products/${productId}`)
      .set(auth(token))
      .expect(200);
    expect(detail.body.usedUnits).toHaveLength(1);

    await request(app.getHttpServer())
      .patch(`/units/${unitId}`)
      .set(auth(token))
      .send({ healthPercent: 93, grade: 'B' })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/units/${unitId}`)
      .set(auth(token))
      .expect(200);

    const after = await request(app.getHttpServer())
      .get(`/products/${productId}`)
      .set(auth(token))
      .expect(200);
    expect(after.body.usedUnits).toHaveLength(0);
  });

  it("hides other shops' products from every route", async () => {
    await request(app.getHttpServer())
      .get(`/products/${productId}`)
      .set(auth(otherToken))
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/products/${productId}`)
      .set(auth(otherToken))
      .send({ pricePoisha: 1 })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/products/${productId}`)
      .set(auth(otherToken))
      .expect(404);

    const list = await request(app.getHttpServer())
      .get('/products')
      .set(auth(otherToken))
      .expect(200);
    expect(list.body).toHaveLength(0);
  });

  it('soft delete hides the product from list and detail', async () => {
    await request(app.getHttpServer())
      .delete(`/products/${productId}`)
      .set(auth(token))
      .expect(200);

    await request(app.getHttpServer())
      .get(`/products/${productId}`)
      .set(auth(token))
      .expect(404);

    const list = await request(app.getHttpServer())
      .get('/products')
      .set(auth(token))
      .expect(200);
    expect(list.body).toHaveLength(1); // only the Archer C6 remains
  });
});
