import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { StorageModule } from '../storage/storage.module';
import { OrdersModule } from '../orders/orders.module';
import { CustomersModule } from '../customers/customers.module';
import { PublicService } from './public.service';
import { PublicController } from './public.controller';
import { OrderRateLimitGuard } from './order-rate-limit.guard';

@Module({
  imports: [DatabaseModule, StorageModule, OrdersModule, CustomersModule],
  controllers: [PublicController],
  providers: [PublicService, OrderRateLimitGuard],
})
export class PublicModule {}
