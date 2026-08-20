import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { StorageModule } from '../storage/storage.module';
import { DiscountsController } from './discounts.controller';

@Module({
  imports: [DatabaseModule, AuthModule, StorageModule],
  controllers: [DiscountsController],
})
export class DiscountsModule {}
