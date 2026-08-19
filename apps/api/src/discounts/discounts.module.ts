import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { DiscountsController } from './discounts.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [DiscountsController],
})
export class DiscountsModule {}
