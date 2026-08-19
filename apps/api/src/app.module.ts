import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthController } from './health/health.controller';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { PublicModule } from './public/public.module';
import { ShopModule } from './shop/shop.module';
import { PoliciesModule } from './policies/policies.module';
import { AssistantModule } from './assistant/assistant.module';
import { EvalsModule } from './evals/evals.module';
import { ListingModule } from './listing/listing.module';
import { DiscountsModule } from './discounts/discounts.module';
import { OrdersModule } from './orders/orders.module';
import { AnalyticsModule } from './analytics/analytics.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Single .env at the repo root; local fallback for running api standalone.
      envFilePath: ['../../.env', '.env'],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGO_URI'),
      }),
    }),
    DatabaseModule,
    AuthModule,
    CatalogueModule,
    PublicModule,
    ShopModule,
    PoliciesModule,
    AssistantModule,
    EvalsModule,
    ListingModule,
    DiscountsModule,
    OrdersModule,
    AnalyticsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
