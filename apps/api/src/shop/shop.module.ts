import { Module } from '@nestjs/common';
import { FraudModule } from '../fraud/fraud.module';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { CourierModule } from '../courier/courier.module';
import { StorageModule } from '../storage/storage.module';
import { ShopController } from './shop.controller';

@Module({
  imports: [DatabaseModule, AuthModule, CourierModule, StorageModule, FraudModule],
  controllers: [ShopController],
})
export class ShopModule {}
