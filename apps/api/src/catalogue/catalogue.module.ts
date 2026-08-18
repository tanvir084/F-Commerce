import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { StorageModule } from '../storage/storage.module';
import { EngineModule } from '../engine/engine.module';
import { CatalogueService } from './catalogue.service';
import { CatalogueController, UnitsController } from './catalogue.controller';

@Module({
  imports: [DatabaseModule, AuthModule, StorageModule, EngineModule],
  controllers: [CatalogueController, UnitsController],
  providers: [CatalogueService],
})
export class CatalogueModule {}
