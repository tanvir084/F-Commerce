import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { EngineModule } from '../engine/engine.module';
import { PoliciesController } from './policies.controller';

@Module({
  imports: [DatabaseModule, AuthModule, EngineModule],
  controllers: [PoliciesController],
})
export class PoliciesModule {}
