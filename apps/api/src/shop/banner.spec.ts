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
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DiscountsModule } from '../discounts/discounts.module';
import { PublicModule } from '../public/public.module';
import { ShopModule } from './shop.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret-that-is-long-enough';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const day = 24 * 60 * 60 * 1000;
const iso = (offset: number) => new Date(Date.now() + offset * day).toISOString();

/** Storefront banner artwork, promo images and the standing shop notice. */
describe('storefront banners & notices (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let uploadDir: string;
  let token: string;
  let slug: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const storefront = () => request(app.getHttpServer()).get(`/public/shops/${slug}`);

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    uploadDir = await mkdtemp(join(tmpdir(), 'fc-banner-'));
    process.env.UPLOAD_DIR = uploadDir;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        DiscountsModule,
        ShopModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await request(app.getHttpServer()).post('/auth/signup').send({
      email: 'banner@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Banner Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    const me = await request(app.getHttpServer()).get('/shops/me').set(auth());
    slug = me.body.slug;
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
    await rm(uploadDir, { recursive: true, force: true });
  });

  it('uploads a shop cover image and shows it on the storefront', async () => {
    const before = await storefront().expect(200);
    expect(before.body.shop.bannerImage).toBeNull();

    const res = await request(app.getHttpServer())
      .post('/shops/me/banner')
      .set(auth())
      .attach('file', TINY_PNG, { filename: 'cover.png', contentType: 'image/png' })
      .expect(201);
    expect(res.body.bannerImage).toContain('/uploads/banners/');

    const after = await storefront().expect(200);
    expect(after.body.shop.bannerImage).toBe(res.body.bannerImage);
  });

  it('removes the cover image again', async () => {
    const res = await request(app.getHttpServer())
      .delete('/shops/me/banner')
      .set(auth())
      .expect(200);
    expect(res.body.bannerImage).toBeNull();
    const page = await storefront().expect(200);
    expect(page.body.shop.bannerImage).toBeNull();
  });

  it('rejects a non-image and a missing file', async () => {
    await request(app.getHttpServer())
      .post('/shops/me/banner')
      .set(auth())
      .attach('file', Buffer.from('hello'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/shops/me/banner')
      .set(auth())
      .field('nope', 'x')
      .expect(400);
  });

  it('shows the shop notice only while it is active', async () => {
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ notice: { text: 'ঈদের ছুটিতে delivery দেরি হবে', tone: 'warning', active: true } })
      .expect(200);

    let page = await storefront().expect(200);
    expect(page.body.shop.notice).toEqual({
      text: 'ঈদের ছুটিতে delivery দেরি হবে',
      tone: 'warning',
    });

    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ notice: { text: 'ঈদের ছুটিতে delivery দেরি হবে', tone: 'warning', active: false } })
      .expect(200);
    page = await storefront().expect(200);
    expect(page.body.shop.notice).toBeNull();

    // An unknown tone is rejected rather than stored.
    await request(app.getHttpServer())
      .patch('/shops/me')
      .set(auth())
      .send({ notice: { text: 'x', tone: 'rainbow', active: true } })
      .expect(400);
  });

  it('attaches a promo image to a campaign and serves it as the storefront promo', async () => {
    const campaign = await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({
        name: 'Eid sale',
        type: 'percent',
        value: 10,
        startsAt: iso(-1),
        endsAt: iso(5),
        bannerText: 'SSD-তে ১০% ছাড়',
      })
      .expect(201);

    const withImage = await request(app.getHttpServer())
      .post(`/discounts/${campaign.body.id}/banner`)
      .set(auth())
      .attach('file', TINY_PNG, { filename: 'promo.png', contentType: 'image/png' })
      .expect(201);
    expect(withImage.body.bannerImage).toContain('/uploads/banners/');

    const page = await storefront().expect(200);
    expect(page.body.shop.promo).toEqual({
      text: 'SSD-তে ১০% ছাড়',
      image: withImage.body.bannerImage,
      endsAt: null, // no countdown unless the seller asks for one
    });
    // Older clients still get the plain text banner.
    expect(page.body.shop.activeBanner).toBe('SSD-তে ১০% ছাড়');

    await request(app.getHttpServer())
      .delete(`/discounts/${campaign.body.id}/banner`)
      .set(auth())
      .expect(200);
    const cleared = await storefront().expect(200);
    expect(cleared.body.shop.promo).toEqual({
      text: 'SSD-তে ১০% ছাড়',
      image: null,
      endsAt: null,
    });
  });

  it('exposes the deadline only when the seller enables a countdown', async () => {
    const campaign = await request(app.getHttpServer())
      .post('/discounts')
      .set(auth())
      .send({
        name: 'Flash hour',
        type: 'percent',
        value: 20,
        startsAt: iso(-1),
        endsAt: iso(1),
        bannerText: 'Flash sale',
        showCountdown: true,
      })
      .expect(201);
    expect(campaign.body.showCountdown).toBe(true);

    const page = await storefront().expect(200);
    expect(page.body.shop.promo.endsAt).toBeTruthy();
  });
});