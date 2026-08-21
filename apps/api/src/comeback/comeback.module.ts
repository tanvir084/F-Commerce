import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { PushModule } from '../push/push.module';
import { StorageModule } from '../storage/storage.module';
import { ComebackService } from './comeback.service';
import { AbandonedController } from './comeback.controller';

@Module({
  imports: [DatabaseModule, AuthModule, PushModule, StorageModule],
  controllers: [AbandonedController],
  providers: [ComebackService],
  exports: [ComebackService],
})
export class ComebackModule {}
