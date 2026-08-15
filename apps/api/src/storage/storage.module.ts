import { Module } from '@nestjs/common';
import { FILE_STORAGE } from './storage.interface';
import { LocalDiskStorage } from './local-disk.storage';

/**
 * STORAGE_DRIVER env var selects the adapter. Only "local" exists in Week 2;
 * Week 8 adds "s3" (Cloudflare R2) behind the same FILE_STORAGE token.
 */
@Module({
  providers: [{ provide: FILE_STORAGE, useClass: LocalDiskStorage }],
  exports: [FILE_STORAGE],
})
export class StorageModule {}
