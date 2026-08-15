import { join } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.enableCors({ origin: config.get<string>('WEB_URL') });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Product images from the local-disk storage adapter (see storage module).
  app.useStaticAssets(
    join(process.cwd(), config.get<string>('UPLOAD_DIR', 'uploads')),
    { prefix: '/uploads/' },
  );

  const port = config.get<number>('API_PORT', 4000);
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}`);
}

bootstrap();
