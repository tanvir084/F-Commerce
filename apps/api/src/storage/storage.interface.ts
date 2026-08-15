/**
 * S3-compatible object storage contract. Week 2 ships the local-disk adapter;
 * Week 8 adds an S3/R2 adapter behind the same token — nothing else changes.
 */
export interface FileStorage {
  /** Save a file under `key` and return the key. */
  put(key: string, data: Buffer, contentType: string): Promise<string>;

  /** Public URL a browser can load the object from. */
  publicUrl(key: string): string;

  delete(key: string): Promise<void>;
}

export const FILE_STORAGE = Symbol('FILE_STORAGE');
