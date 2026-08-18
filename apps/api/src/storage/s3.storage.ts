import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { FileStorage } from './storage.interface';

/**
 * S3-compatible adapter (Cloudflare R2, AWS S3, MinIO…) — selected with
 * STORAGE_DRIVER=s3. Cheap hosts have ephemeral disks (BUILD_PLAN Week 8),
 * so production images live here. The bucket must be public-read (or fronted
 * by a public bucket URL / CDN) — S3_PUBLIC_URL is that public base.
 */
@Injectable()
export class S3Storage implements FileStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string;

  constructor(config: ConfigService) {
    this.client = new S3Client({
      region: config.get<string>('S3_REGION', 'auto'),
      endpoint: config.getOrThrow<string>('S3_ENDPOINT'),
      credentials: {
        accessKeyId: config.getOrThrow<string>('S3_ACCESS_KEY_ID'),
        secretAccessKey: config.getOrThrow<string>('S3_SECRET_ACCESS_KEY'),
      },
    });
    this.bucket = config.getOrThrow<string>('S3_BUCKET');
    this.publicBase = config
      .getOrThrow<string>('S3_PUBLIC_URL')
      .replace(/\/+$/, '');
  }

  async put(key: string, data: Buffer, contentType: string): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        ContentType: contentType,
      }),
    );
    return key;
  }

  publicUrl(key: string): string {
    return `${this.publicBase}/${key}`;
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}
