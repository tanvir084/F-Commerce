import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { EngineModule } from '../engine/engine.module';
import { FraudModule } from '../fraud/fraud.module';
import { CourierModule } from '../courier/courier.module';
import { OrdersService } from './orders.service';
import { BlocklistService } from './blocklist.service';
import { BlocklistController, OrdersController } from './orders.controller';

@Module({
  imports: [DatabaseModule, AuthModule, EngineModule, FraudModule, CourierModule],
  controllers: [OrdersController, BlocklistController],
  providers: [OrdersService, BlocklistService],
  exports: [OrdersService, BlocklistService],
})
export class OrdersModule {}
