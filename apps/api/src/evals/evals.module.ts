import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { EngineModule } from '../engine/engine.module';
import { EvalsService } from './evals.service';
import { EvalsController } from './evals.controller';

@Module({
  imports: [DatabaseModule, AuthModule, EngineModule],
  controllers: [EvalsController],
  providers: [EvalsService],
  exports: [EvalsService],
})
export class EvalsModule {}
