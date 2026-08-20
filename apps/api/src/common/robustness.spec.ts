import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { OrdersModule } from '../orders/orders.module';
import { HttpExceptionFilter } from './http-exception.filter';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';

/** Bad input must produce clean 4xx responses — never a 500 with a stack. */
describe('robustness (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let uploadDir: string;
  let token: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    uploadDir = await mkdtemp(join(tmpdir(), 'fc-robust-'));
    process.env.UPLOAD_DIR = uploadDir;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        OrdersModule,
      ],
      providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'robust@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Robust Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
    await rm(uploadDir, { recursive: true, force: true });
  });

  it('answers 400 (not 500) for a malformed id in the path', async () => {
    const get = await request(app.getHttpServer())
      .get('/products/not-an-id')
      .set(auth());
    expect(get.status).toBe(400);
    expect(get.body.message).toMatch(/Invalid/);

    await request(app.getHttpServer())
      .patch('/orders/not-an-id')
      .set(auth())
      .send({ status: 'shipped' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/units/not-an-id')
      .set(auth())
      .send({ healthPercent: 90 })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/discounts/not-an-id')
      .set(auth())
      .send({ active: false })
      .expect(400);

    await request(app.getHttpServer())
      .delete('/blocklist/not-an-id')
      .set(auth())
      .expect(400);

    await request(app.getHttpServer())
      .delete('/products/not-an-id')
      .set(auth())
      .expect(400);
  });

  it('answers 404 for a well-formed id that does not exist', async () => {
    const ghost = '6a0000000000000000000000';
    await request(app.getHttpServer()).get(`/products/${ghost}`).set(auth()).expect(404);
    await request(app.getHttpServer())
      .patch(`/orders/${ghost}`)
      .set(auth())
      .send({ status: 'shipped' })
      .expect(404);
  });

  it('answers 400 when an upload arrives without a file', async () => {
    const product = await request(app.getHttpServer())
      .post('/products')
      .set(auth())
      .send({ name: 'X', category: 'router', condition: 'new', pricePoisha: 1000, stock: 1 });

    const res = await request(app.getHttpServer())
      .post(`/products/${product.body.id}/images`)
      .set(auth())
      .field('wrongField', 'no file here');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Attach an image/);
  });

  it('never leaks internals on an unexpected failure', async () => {
    const res = await request(app.getHttpServer())
      .get('/products/not-an-id')
      .set(auth());
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts:|node_modules/);
  });
});
