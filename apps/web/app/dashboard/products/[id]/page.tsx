'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { api, ApiError } from '@/lib/api';
import { ProductForm, ProductFormValues } from '@/components/ProductForm';
import { ImagesPanel } from '@/components/ImagesPanel';
import { UnitsPanel } from '@/components/UnitsPanel';
import { useFeatures } from '@/lib/shop-features';
import { useConfirm } from '@/components/ConfirmDialog';
import type { ProductDetail } from '@/lib/types';

export default function EditProductPage() {
  const { t } = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const features = useFeatures();
  const { confirm, dialog } = useConfirm();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [pausing, setPausing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      setProduct(await api<ProductDetail>(`/products/${id}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the product');
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(values: ProductFormValues) {
    await api(`/products/${id}`, { method: 'PATCH', body: values });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    load();
  }

  async function remove() {
    const ok = await confirm(
      t('Delete this product? It will disappear from the catalogue.'),
      { danger: true },
    );
    if (!ok) return;
    try {
      await api(`/products/${id}`, { method: 'DELETE' });
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
      return;
    }
    router.push('/dashboard/products');
  }

  async function togglePause() {
    if (!product) return;
    setPausing(true);
    try {
      const updated = await api<ProductDetail>(`/products/${product.id}/sold-out-today`, {
        method: 'PATCH',
        body: { soldOut: !product.soldOutToday },
      });
      setProduct({ ...product, ...updated });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Could not save'));
    } finally {
      setPausing(false);
    }
  }

  if (error) {
    return (
      <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
    );
  }
  if (!product) {
    return <p className="py-12 text-center text-sm text-gray-500">{t('Loading…')}</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <Link href="/dashboard/products" className="text-sm text-gray-500 hover:underline">
            ← Products
          </Link>
          <h1 className="text-2xl font-bold">{product.name}</h1>
        </div>
        <div className="flex items-center gap-3">
          {saved && <span className="text-sm font-medium text-green-600">{t('Saved ✓')}</span>}
          <button
            onClick={remove}
            className="rounded-md border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            {t('Delete product')}
          </button>
        </div>
      </div>

      {/* One tap, and it clears itself overnight. A seller who has to
          remember to undo something will eventually not. */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
          product.soldOutToday
            ? 'border-amber-200 bg-amber-50'
            : 'border-gray-200 bg-white'
        }`}
      >
        <div>
          <p className="text-sm font-semibold">
            {product.soldOutToday ? t('Sold out for today') : t('Available')}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            {product.soldOutToday
              ? t('Buyers are told it is back tomorrow. Stock is untouched.')
              : t('Pause it for the rest of the day without changing stock.')}
          </p>
        </div>
        <button
          onClick={togglePause}
          disabled={pausing}
          className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${
            product.soldOutToday
              ? 'bg-green-600 text-white hover:bg-green-700'
              : 'border border-amber-300 text-amber-700 hover:bg-amber-50'
          }`}
        >
          {product.soldOutToday ? t('Available again') : t('Sold out today')}
        </button>
      </div>

      <ProductForm initial={product} submitLabel={t('Save changes')} onSubmit={save} />

      <ImagesPanel
        product={product}
        onChange={(updated) => setProduct({ ...product, ...updated })}
      />

      {/* Any product can carry QR-tagged units, not just second-hand ones. */}
      {features.usedUnits && (
        <UnitsPanel
          productId={product.id}
          productName={product.name}
          condition={product.condition}
          defaultWarrantyMonths={product.warrantyMonths}
          defaultWarrantyUnit={product.warrantyUnit}
          units={product.usedUnits}
          onChange={load}
        />
      )}
      {dialog}
    </div>
  );
}
