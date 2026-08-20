import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { EngineModule } from '../engine/engine.module';
import { AssistantController } from './assistant.controller';

@Module({
  imports: [DatabaseModule, AuthModule, EngineModule, BillingModule],
  controllers: [AssistantController],
})
export class AssistantModule {}
