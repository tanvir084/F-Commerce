'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { api } from '@/lib/api';
import { formatTaka, formatWarranty } from '@/lib/format';
import { useFeatures } from '@/lib/shop-features';
import { OnboardingChecklist } from '@/components/OnboardingChecklist';
import type { Product, ProductCondition } from '@/lib/types';

export default function ProductsPage() {
  const { t } = useT();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [search, setSearch] = useState('');
  const features = useFeatures();
  const [condition, setCondition] = useState<'' | ProductCondition>('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<'newest' | 'price-asc' | 'price-desc' | 'name' | 'stock'>('newest');
  const [allCategories, setAllCategories] = useState<string[]>([]);
  const [slug, setSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (searchTerm: string, cond: string, cat: string) => {
    const params = new URLSearchParams();
    if (searchTerm) params.set('search', searchTerm);
    if (cond) params.set('condition', cond);
    if (cat) params.set('category', cat);
    const query = params.toString();
    try {
      setProducts(await api<Product[]>(`/products${query ? `?${query}` : ''}`));
      setError(null);
    } catch {
      setError(t('Could not load products — is the API running?'));
    }
  }, [t]);

  // Debounced reload on search/filter change.
  useEffect(() => {
    const timer = setTimeout(() => load(search, condition, category), 300);
    return () => clearTimeout(timer);
  }, [search, condition, category, load]);

  useEffect(() => {
    api<{ slug: string }>('/shops/me').then((s) => setSlug(s.slug)).catch(() => {});
  }, []);

  // Category options come from the full catalogue, not the filtered view.
  useEffect(() => {
    api<Product[]>('/products')
      .then((all) => setAllCategories([...new Set(all.map((p) => p.category))].sort()))
      .catch(() => {});
  }, []);

  const sorted = products
    ? [...products].sort((a, b) => {
        switch (sort) {
          case 'price-asc':
            return a.pricePoisha - b.pricePoisha;
          case 'price-desc':
            return b.pricePoisha - a.pricePoisha;
          case 'name':
            return a.name.localeCompare(b.name);
          case 'stock':
            return a.stock - b.stock;
          default:
            return 0; // API already returns newest first
        }
      })
    : null;

  return (
    <div className="mx-auto max-w-5xl">
      {products !== null && !search && !condition && (
        <OnboardingChecklist productCount={products.length} />
      )}
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{t('Products')}</h1>
        <span className="flex items-center gap-2.5">
          {slug && (
            <a
              href={`/s/${slug}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              {t('View storefront')} ↗
            </a>
          )}
          <Link
            href="/dashboard/products/new"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            {t('+ Add product')}
          </Link>
        </span>
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Search by name…')}
          className="w-64 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        {features.condition && (
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value as '' | ProductCondition)}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">{t('All conditions')}</option>
            <option value="new">{t('New')}</option>
            <option value="pre-owned">{t('Pre-owned')}</option>
          </select>
        )}
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">{t('All categories')}</option>
          {allCategories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="newest">{t('Newest first')}</option>
          <option value="price-asc">{t('Price: low to high')}</option>
          <option value="price-desc">{t('Price: high to low')}</option>
          <option value="name">{t('Name (A–Z)')}</option>
          <option value="stock">{t('Low stock first')}</option>
        </select>
      </div>

      {error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {products === null && !error && (
        <p className="py-12 text-center text-sm text-gray-500">{t('Loading…')}</p>
      )}

      {products?.length === 0 && (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center">
          <p className="mb-2 font-medium">
            {search || condition ? t('No products match') : t('No products yet')}
          </p>
          <p className="text-sm text-gray-500">
            {search || condition ? (
              t('Try a different search or clear the filter.')
            ) : (
              <>
                Your catalogue is empty —{' '}
                <Link href="/dashboard/products/new" className="font-medium text-blue-600 hover:underline">
                  add your first product
                </Link>{' '}
                and it appears on your storefront instantly.
              </>
            )}
          </p>
        </div>
      )}

      {!!products?.length && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-gray-200 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                {features.condition && <th className="px-4 py-3">Condition</th>}
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Stock</th>
                {features.warranty && <th className="px-4 py-3">Warranty</th>}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sorted!.map((product) => (
                <tr key={product.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-3">
                      <span className="flex h-9.5 w-9.5 flex-none items-center justify-center overflow-hidden rounded-[10px] bg-gradient-to-br from-blue-50 to-blue-100">
                        {product.images[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={product.images[0].url}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                          </svg>
                        )}
                      </span>
                      <span className="flex flex-col">
                        <span className="font-medium">{product.name}</span>
                        <span className="text-xs text-gray-400">{product.category}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{product.category}</td>
                  {features.condition && (
                    <td className="px-4 py-3">
                      <ConditionBadge condition={product.condition} />
                    </td>
                  )}
                  <td className="font-baloo px-4 py-3 text-[15px] font-bold">
                    {formatTaka(product.pricePoisha)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          product.stock === 0
                            ? 'bg-red-500'
                            : product.stock <= 2
                              ? 'bg-amber-500'
                              : 'bg-green-500'
                        }`}
                      />
                      {product.stock}
                    </span>
                  </td>
                  {features.warranty && (
                    <td className="px-4 py-3 text-gray-600">
                      {product.warrantyMonths > 0
                        ? formatWarranty(product.warrantyMonths, product.warrantyUnit ?? 'months')
                        : '—'}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/dashboard/products/${product.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {t('Edit')}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ConditionBadge({ condition }: { condition: ProductCondition }) {
  return condition === 'new' ? (
    <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
      New
    </span>
  ) : (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
      Pre-owned
    </span>
  );
}
