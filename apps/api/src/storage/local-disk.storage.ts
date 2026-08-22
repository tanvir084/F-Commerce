import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileStorage } from './storage.interface';

/**
 * Writes under UPLOAD_DIR (default ./uploads), served statically by main.ts
 * at /uploads/<key>. Keys are relative paths like "products/<id>/<file>".
 */
@Injectable()
export class LocalDiskStorage implements FileStorage {
  private readonly root: string;
  private readonly apiUrl: string;

  constructor(config: ConfigService) {
    this.root = join(process.cwd(), config.get<string>('UPLOAD_DIR', 'uploads'));
    this.apiUrl = config.get<string>('API_URL', 'http://localhost:4000');
  }

  async put(key: string, data: Buffer, _contentType: string): Promise<string> {
    const path = this.safePath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
    return key;
  }

  publicUrl(key: string): string {
    return `${this.apiUrl}/uploads/${key}`;
  }

  async delete(key: string): Promise<void> {
    await rm(this.safePath(key), { force: true });
  }

  /** Keys come from our own code, but never allow escaping the upload root. */
  private safePath(key: string): string {
    const path = normalize(join(this.root, key));
    // Compare against root + separator: a bare prefix check would accept a
    // SIBLING directory like "<root>-evil".
    if (path !== this.root && !path.startsWith(this.root + sep)) {
      throw new Error(`Storage key escapes upload root: ${key}`);
    }
    return path;
  }
}
