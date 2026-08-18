import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FILE_STORAGE } from './storage.interface';
import { LocalDiskStorage } from './local-disk.storage';
import { S3Storage } from './s3.storage';

/**
 * STORAGE_DRIVER selects the adapter behind the same FILE_STORAGE token:
 *   local (default) — disk under UPLOAD_DIR, served at /uploads (dev)
 *   s3              — S3-compatible bucket, e.g. Cloudflare R2 (production)
 */
@Module({
  providers: [
    {
      provide: FILE_STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const driver = config.get<string>('STORAGE_DRIVER', 'local');
        switch (driver) {
          case 'local':
            return new LocalDiskStorage(config);
          case 's3':
            return new S3Storage(config);
          default:
            throw new Error(`Unknown STORAGE_DRIVER: ${driver}`);
        }
      },
    },
  ],
  exports: [FILE_STORAGE],
})
export class StorageModule {}
