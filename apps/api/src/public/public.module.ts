import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { StorageModule } from '../storage/storage.module';
import { PublicService } from './public.service';
import { PublicController } from './public.controller';

@Module({
  imports: [DatabaseModule, StorageModule],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
