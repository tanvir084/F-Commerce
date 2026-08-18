import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { EngineModule } from '../engine/engine.module';
import { AssistantController } from './assistant.controller';

@Module({
  imports: [DatabaseModule, AuthModule, EngineModule],
  controllers: [AssistantController],
})
export class AssistantModule {}
