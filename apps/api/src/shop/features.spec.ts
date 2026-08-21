import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { ShopModule } from './shop.module';
import { PublicModule } from '../public/public.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

/**
 * Not every shop sells electronics. A clothing brand turns warranty, condition
 * and per-unit verification off, and none of it may reach its buyers.
 */
describe('shop feature switches (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let auth: { Authorization: string };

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

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'owner@example.com',
      password: 'password123',
      shopNameBn: 'রঙ',
      shopNameEn: 'Rong',
      contactPhone: '01711111111',
    });
    auth = { Authorization: `Bearer ${signup.body.token}` };

    await request(app.getHttpServer())
      .post('/products')
      .set(auth)
      .send({
        name: 'Cotton Panjabi',
        category: 'panjabi',
        condition: 'new',
        pricePoisha: 180000,
        stock: 4,
      });
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  it('defaults every feature on, with used-unit trust badges', async () => {
    const res = await request(app.getHttpServer()).get('/shops/me').set(auth).expect(200);

    expect(res.body.features).toEqual({
      warranty: true,
      usedUnits: true,
      condition: true,
    });
    expect(res.body.trustBadges.map((b: { icon: string }) => b.icon)).toEqual([
      'shield',
      'truck',
      'qr',
    ]);
  });

  it('merges a partial update instead of resetting the other switches', async () => {
    const res = await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth)
      .send({ features: { warranty: false } })
      .expect(200);

    expect(res.body.features).toEqual({
      warranty: false,
      usedUnits: true,
      condition: true,
    });
  });

  it('drops the used-unit badges once the shop stops selling used goods', async () => {
    const res = await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth)
      .send({ features: { usedUnits: false, condition: false } })
      .expect(200);

    // No warranty and no used units left → delivery is the only default promise.
    expect(res.body.trustBadges).toEqual([
      { icon: 'truck', text: 'সারাদেশে delivery' },
    ]);
  });

  it('publishes the switches and custom badges to the storefront', async () => {
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth)
      .send({
        trustBadges: [
          { icon: 'check', text: '৭ দিনে exchange' },
          { icon: 'truck', text: 'সারাদেশে delivery' },
        ],
      })
      .expect(200);

    const res = await request(app.getHttpServer())
      .get('/public/shops/rong')
      .expect(200);

    expect(res.body.shop.features).toEqual({
      warranty: false,
      usedUnits: false,
      condition: false,
    });
    expect(res.body.shop.trustBadges).toEqual([
      { icon: 'check', text: '৭ দিনে exchange' },
      { icon: 'truck', text: 'সারাদেশে delivery' },
    ]);
  });

  it('takes null badges back to the defaults for the current features', async () => {
    const res = await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth)
      .send({ trustBadges: null })
      .expect(200);

    expect(res.body.trustBadges).toEqual([
      { icon: 'truck', text: 'সারাদেশে delivery' },
    ]);
  });

  it('rejects an unknown badge icon and more than four badges', async () => {
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth)
      .send({ trustBadges: [{ icon: 'rocket', text: 'fast' }] })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth)
      .send({
        trustBadges: Array.from({ length: 5 }, () => ({ icon: 'check', text: 'x' })),
      })
      .expect(400);
  });
});
