import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PlanService } from './plan.service';
import { BillingController } from './billing.controller';
import { AdminController } from './admin.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [BillingController, AdminController],
  providers: [PlanService],
  exports: [PlanService],
})
export class BillingModule {}
