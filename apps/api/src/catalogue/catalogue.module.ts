import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { ComebackModule } from '../comeback/comeback.module';
import { StorageModule } from '../storage/storage.module';
import { EngineModule } from '../engine/engine.module';
import { CatalogueService } from './catalogue.service';
import { CatalogueController, UnitsController } from './catalogue.controller';

@Module({
  imports: [DatabaseModule, AuthModule, StorageModule, EngineModule, BillingModule, ComebackModule],
  controllers: [CatalogueController, UnitsController],
  providers: [CatalogueService],
})
export class CatalogueModule {}
