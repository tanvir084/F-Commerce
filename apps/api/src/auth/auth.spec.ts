import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from './auth.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

describe('auth (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;

  const signupBody = {
    email: 'seller@techmohol.com',
    password: 'super-secret-1',
    shopNameBn: 'টেক মহল',
    shopNameEn: 'Tech Mohol',
    contactPhone: '01700000000',
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    // Same pipe as main.ts bootstrap.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  it('signs up, creating a shop with a slug derived from the English name', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody)
      .expect(201);

    expect(res.body.token).toBeDefined();
    expect(res.body.shop.slug).toBe('tech-mohol');
    expect(res.body.shop.name.bn).toBe('টেক মহল');
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ ...signupBody, shopNameEn: 'Second Shop' })
      .expect(409);
  });

  it('gives the second shop with the same name a distinct slug', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ ...signupBody, email: 'second@example.com' })
      .expect(201);

    expect(res.body.shop.slug).toBe('tech-mohol-2');
  });

  it('rejects invalid signup payloads with 400', async () => {
    await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ ...signupBody, email: 'not-an-email' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ ...signupBody, email: 'x@y.com', password: 'short' })
      .expect(400);
  });

  it('logs in with correct credentials and rejects wrong password', async () => {
    const ok = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: signupBody.email, password: signupBody.password })
      .expect(201);
    expect(ok.body.token).toBeDefined();

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: signupBody.email, password: 'wrong-password-1' })
      .expect(401);
  });

  it('serves /auth/me with a valid token only', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: signupBody.email, password: signupBody.password });

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`)
      .expect(200);
    expect(me.body.email).toBe(signupBody.email);
    expect(me.body.shop.slug).toBe('tech-mohol');

    await request(app.getHttpServer()).get('/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', 'Bearer garbage.token.here')
      .expect(401);
  });
});
