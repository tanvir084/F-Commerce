import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Trust the reverse proxy so rate limiting sees the real client IP.
    bodyParser: true,
  });
  const config = app.get(ConfigService);
  app.set('trust proxy', 1);

  // Security headers. crossOriginResourcePolicy is relaxed so the web app can
  // render product images served from /uploads on a different origin.
  app.use(
    helmet({
      contentSecurityPolicy: false, // API serves JSON + images, not HTML
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // CORS allowlist: WEB_URL plus anything in EXTRA_CORS_ORIGINS (comma list).
  const origins = [
    config.get<string>('WEB_URL') ?? 'http://localhost:3000',
    ...(config.get<string>('EXTRA_CORS_ORIGINS') ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  ];
  app.enableCors({
    origin: (origin, callback) => {
      // Same-origin/server-side calls (curl, SSR) send no Origin header.
      // Unknown origins simply get no CORS header — the browser then blocks
      // the response. Erroring here would turn a policy decision into a 500.
      callback(null, !origin || origins.includes(origin));
    },
    credentials: true,
  });

  // JSON bodies are small (orders, settings, themes); image uploads go
  // through multer with its own 5 MB limit.
  app.useBodyParser('json', { limit: '512kb' });
  app.useBodyParser('urlencoded', { limit: '512kb', extended: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    }),
  );

  // Product images from the local-disk storage adapter (see storage module).
  app.useStaticAssets(
    join(process.cwd(), config.get<string>('UPLOAD_DIR', 'uploads')),
    { prefix: '/uploads/', maxAge: '7d' },
  );

  const port = config.get<number>('API_PORT', 4000);
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}`);
}

void bootstrap();
