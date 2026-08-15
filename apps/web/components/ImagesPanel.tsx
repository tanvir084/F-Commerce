'use client';

import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { Product } from '@/lib/types';

export function ImagesPanel({
  product,
  onChange,
}: {
  product: Product;
  onChange: (updated: Product) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setError(null);
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const updated = await api<Product>(`/products/${product.id}/images`, {
        method: 'POST',
        formData,
      });
      onChange(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function remove(key: string) {
    setError(null);
    try {
      const updated = await api<Product>(
        `/products/${product.id}/images?key=${encodeURIComponent(key)}`,
        { method: 'DELETE' },
      );
      onChange(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
    }
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Images</h2>
        <label className="cursor-pointer rounded-md bg-gray-100 px-3 py-1.5 text-sm font-medium hover:bg-gray-200">
          {busy ? 'Uploading…' : '+ Upload image'}
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
            }}
          />
        </label>
      </div>

      {error && (
        <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {product.images.length === 0 ? (
        <p className="text-sm text-gray-500">No images yet (JPEG/PNG/WebP, max 5 MB).</p>
      ) : (
        <div className="flex flex-wrap gap-3">
          {product.images.map((image) => (
            <div key={image.key} className="group relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.url}
                alt={product.name}
                className="h-24 w-24 rounded-md border border-gray-200 object-cover"
              />
              <button
                onClick={() => remove(image.key)}
                className="absolute -right-2 -top-2 hidden h-6 w-6 rounded-full bg-red-600 text-xs text-white group-hover:block"
                aria-label="Remove image"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
