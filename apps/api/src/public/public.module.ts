import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { StorageModule } from '../storage/storage.module';
import { OrdersModule } from '../orders/orders.module';
import { CustomersModule } from '../customers/customers.module';
import { CouponsModule } from '../coupons/coupons.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { PushModule } from '../push/push.module';
import { ComebackModule } from '../comeback/comeback.module';
import { PublicService } from './public.service';
import { PublicController } from './public.controller';


@Module({
  imports: [
    DatabaseModule,
    StorageModule,
    OrdersModule,
    CustomersModule,
    CouponsModule,
    ReviewsModule,
    PushModule,
    ComebackModule,
  ],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
