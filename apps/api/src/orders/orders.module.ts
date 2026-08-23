import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { EngineModule } from '../engine/engine.module';
import { FraudModule } from '../fraud/fraud.module';
import { CourierModule } from '../courier/courier.module';
import { BillingModule } from '../billing/billing.module';
import { EventsModule } from '../events/events.module';
import { PushModule } from '../push/push.module';
import { OrdersService } from './orders.service';
import { VerificationService } from './verification.service';
import { CustomersModule } from '../customers/customers.module';
import { BlocklistService } from './blocklist.service';
import {
  BlocklistController,
  OrdersController,
  ShopCustomersController,
  StockAlertsController,
} from './orders.controller';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    EngineModule,
    FraudModule,
    CourierModule,
    BillingModule,
    EventsModule,
    PushModule,
    CustomersModule,
  ],
  controllers: [
    OrdersController,
    BlocklistController,
    ShopCustomersController,
    StockAlertsController,
  ],
  providers: [OrdersService, BlocklistService, VerificationService],
  exports: [OrdersService, BlocklistService, VerificationService],
})
export class OrdersModule {}
