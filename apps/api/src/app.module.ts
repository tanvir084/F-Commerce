import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './common/env.validation';
import { SanitizeMiddleware } from './common/security/sanitize.middleware';
import { HttpExceptionFilter } from './common/http-exception.filter';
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
import { ExpensesModule } from './expenses/expenses.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { BillingModule } from './billing/billing.module';
import { CustomersModule } from './customers/customers.module';
import { CouponsModule } from './coupons/coupons.module';
import { ReviewsModule } from './reviews/reviews.module';
import { EventsModule } from './events/events.module';
import { PushModule } from './push/push.module';
import { ComebackModule } from './comeback/comeback.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Single .env at the repo root; local fallback for running api standalone.
      envFilePath: ['../../.env', '.env'],
      validate: validateEnv,
    }),
    // Baseline abuse protection for every route; auth and public write
    // endpoints tighten this further with @Throttle.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            name: 'default',
            ttl: 60_000,
            limit: Number(config.get('RATE_LIMIT_MAX') ?? 300),
          },
        ],
      }),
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
    ExpensesModule,
    BillingModule,
    CustomersModule,
    CouponsModule,
    ReviewsModule,
    EventsModule,
    PushModule,
    ComebackModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(SanitizeMiddleware).forRoutes('*');
  }
}
