import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { CourierModule } from '../courier/courier.module';
import { ShopController } from './shop.controller';

@Module({
  imports: [DatabaseModule, AuthModule, CourierModule],
  controllers: [ShopController],
})
export class ShopModule {}
