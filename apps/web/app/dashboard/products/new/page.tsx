'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ProductForm, ProductFormValues } from '@/components/ProductForm';
import type { Product } from '@/lib/types';

export default function NewProductPage() {
  const { t } = useT();
  const router = useRouter();

  async function create(values: ProductFormValues) {
    const product = await api<Product>('/products', {
      method: 'POST',
      body: values,
    });
    // Straight to edit mode so images/units can be added.
    router.push(`/dashboard/products/${product.id}`);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <Link href="/dashboard/products" className="text-sm text-gray-500 hover:underline">
          ← {t('Products')}
        </Link>
        <h1 className="text-2xl font-bold">{t('Add product')}</h1>
      </div>
      <ProductForm submitLabel={t('Create product')} onSubmit={create} />
    </div>
  );
}
