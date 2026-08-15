import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ShopController } from './shop.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ShopController],
})
export class ShopModule {}
