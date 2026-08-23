'use client';

import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { poishaToTakaInput, takaInputToPoisha, toInt } from '@/lib/format';
import type { Product, ProductCondition, ProductOption, Spec } from '@/lib/types';
import {
  draftsFromVariants,
  VariantDraft,
  VariantEditor,
  variantsFromDrafts,
} from '@/components/VariantEditor';
import { useShopConfig } from '@/lib/shop-features';
import { useT } from '@/lib/i18n';

export interface ProductFormValues {
  name: string;
  category: string;
  condition: ProductCondition;
  pricePoisha: number;
  buyPricePoisha: number;
  stock: number;
  warrantyMonths: number;
  warrantyUnit: 'days' | 'months' | 'years';
  warrantyNotes?: string;
  preOrderEnabled: boolean;
  preOrderExpectedAt: string | null;
  preOrderAdvancePoisha: number;
  /** null = follow the shop's pickup discount. */
  pickupDiscountPoisha: number | null;
  options: ProductOption[];
  variants: Array<{
    values: string[];
    pricePoisha: number;
    stock: number;
    buyPricePoisha: number;
  }>;
  specs: Spec[];
}

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const label = 'mb-1 block text-sm font-medium';

export function ProductForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Product;
  submitLabel: string;
  onSubmit: (values: ProductFormValues) => Promise<void>;
}) {
  const { t } = useT();
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const { features, pickupDiscountPoisha: shopPickupDiscountPoisha } = useShopConfig();
  const [condition, setCondition] = useState<ProductCondition>(
    initial?.condition ?? 'new',
  );
  const [priceTaka, setPriceTaka] = useState(
    initial ? poishaToTakaInput(initial.pricePoisha) : '',
  );
  const [buyPriceTaka, setBuyPriceTaka] = useState(
    initial?.buyPricePoisha ? poishaToTakaInput(initial.buyPricePoisha) : '',
  );
  const [stock, setStock] = useState(String(initial?.stock ?? 1));
  const [warrantyMonths, setWarrantyMonths] = useState(
    String(initial?.warrantyMonths ?? 0),
  );
  const [warrantyUnit, setWarrantyUnit] = useState<'days' | 'months' | 'years'>(
    initial?.warrantyUnit ?? 'months',
  );
  const [warrantyNotes, setWarrantyNotes] = useState(initial?.warrantyNotes ?? '');
  // Blank = follow the shop's pickup discount; a number overrides it, and 0
  // deliberately excludes this product from the offer.
  const [pickupDiscountTaka, setPickupDiscountTaka] = useState(
    initial?.pickupDiscountPoisha == null
      ? ''
      : poishaToTakaInput(initial.pickupDiscountPoisha),
  );
  const [options, setOptions] = useState<ProductOption[]>(initial?.options ?? []);
  const [variants, setVariants] = useState<VariantDraft[]>(() =>
    draftsFromVariants(initial?.variants ?? []),
  );
  const [preOrderEnabled, setPreOrderEnabled] = useState(initial?.preOrderEnabled ?? false);
  const [preOrderExpectedAt, setPreOrderExpectedAt] = useState(
    initial?.preOrderExpectedAt ? initial.preOrderExpectedAt.slice(0, 10) : '',
  );
  const [preOrderAdvanceTaka, setPreOrderAdvanceTaka] = useState(
    initial?.preOrderAdvancePoisha ? poishaToTakaInput(initial.preOrderAdvancePoisha) : '',
  );
  const [specs, setSpecs] = useState<Spec[]>(initial?.specs ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // With a variant grid the product's own price/stock/buy price are derived,
  // so the single-value fields for them are hidden rather than ignored.
  const usingVariants =
    options.length > 0 && options.every((o) => o.name && o.values.length > 0);

  function setSpec(index: number, key: keyof Spec, value: string) {
    setSpecs((all) =>
      all.map((spec, i) => (i === index ? { ...spec, [key]: value } : spec)),
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onSubmit({
        name: name.trim(),
        category: category.trim(),
        condition,
        pricePoisha: takaInputToPoisha(priceTaka || '0'),
        buyPricePoisha: takaInputToPoisha(buyPriceTaka || '0'),
        stock: toInt(stock, 0),
        options,
        variants: variantsFromDrafts(variants),
        preOrderEnabled,
        preOrderExpectedAt: preOrderExpectedAt
          ? new Date(`${preOrderExpectedAt}T12:00:00`).toISOString()
          : null,
        preOrderAdvancePoisha: takaInputToPoisha(preOrderAdvanceTaka || '0'),
        warrantyMonths: toInt(warrantyMonths, 0),
      warrantyUnit,
        warrantyNotes: warrantyNotes.trim() || undefined,
        pickupDiscountPoisha:
          pickupDiscountTaka.trim() === ''
            ? null
            : takaInputToPoisha(pickupDiscountTaka),
        specs: specs.filter((s) => s.label.trim() && s.value.trim()),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the API');
    } finally {
      // Must run on success too: the edit page stays mounted, and leaving
      // busy=true would disable the form until a full reload.
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-gray-200 bg-white p-6"
    >
      {error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className={label}>{t('Name')}</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>

        <label className="block">
          <span className={label}>{t('Category')}</span>
          <input
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="router / mini-pc / ssd / ram…"
            className={field}
          />
        </label>

        {/* Only shops that actually resell used goods choose a condition. */}
        {features.condition && (
          <label className="block">
            <span className={label}>{t('Condition')}</span>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as ProductCondition)}
              className={field}
            >
              <option value="new">{t('New')}</option>
              <option value="pre-owned">{t('Pre-owned')}</option>
            </select>
          </label>
        )}

        {!usingVariants && (
        <label className="block">
          <span className={label}>{t('Selling price (৳)')}</span>
          <input
            required
            type="number"
            min="0"
            step="0.01"
            value={priceTaka}
            onChange={(e) => setPriceTaka(e.target.value)}
            className={field}
          />
        </label>
        )}

        {!usingVariants && (
        <label className="block">
          <span className={label}>{t('Buy price (৳)')}</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={buyPriceTaka}
            onChange={(e) => setBuyPriceTaka(e.target.value)}
            placeholder={t('optional')}
            className={field}
          />
          <span className="mt-1 block text-xs text-gray-500">
            {t('Never shown to buyers — it is what turns the report into profit, not just sales.')}
          </span>
        </label>
        )}

        {!usingVariants && (
          <label className="block">
            <span className={label}>{t('Stock')}</span>
            <input
              required
              type="number"
              min="0"
              step="1"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className={field}
            />
          </label>
        )}

        {features.warranty && (
          <div className="block">
            <span className={label}>{t('Warranty')}</span>
            <div className="flex gap-2">
              <input
                type="number"
                min="0"
                max="3650"
                step="1"
                value={warrantyMonths}
                onChange={(e) => setWarrantyMonths(e.target.value)}
                className={field}
              />
              <select
                value={warrantyUnit}
                onChange={(e) =>
                  setWarrantyUnit(e.target.value as 'days' | 'months' | 'years')
                }
                className={`${field} w-28 flex-none`}
              >
                <option value="days">{t('days')}</option>
                <option value="months">{t('months')}</option>
                <option value="years">{t('years')}</option>
              </select>
            </div>
          </div>
        )}

        <label className="block">
          <span className={label}>
            {t('Pickup discount (৳)')}
            <span className="ml-1 font-normal text-gray-400">
              — {t('blank = shop default')}
            </span>
          </span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={pickupDiscountTaka}
            onChange={(e) => setPickupDiscountTaka(e.target.value)}
            placeholder={
              shopPickupDiscountPoisha > 0
                ? poishaToTakaInput(shopPickupDiscountPoisha)
                : '0'
            }
            className={field}
          />
        </label>

        {features.warranty && (
          <label className="block sm:col-span-2">
            <span className={label}>{t('Warranty notes')}</span>
            <input
              value={warrantyNotes}
              onChange={(e) => setWarrantyNotes(e.target.value)}
              placeholder="e.g. Official 12 months / shop warranty 3 months"
              className={field}
            />
          </label>
        )}
      </div>

      {/* Selling past zero stock, deliberately opt-in: overselling by
          accident is worse than not having the feature. */}
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={preOrderEnabled}
            onChange={(e) => setPreOrderEnabled(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-blue-600"
          />
          <span className="flex flex-col">
            <span className="text-sm font-medium">{t('Take pre-orders when out of stock')}</span>
            <span className="text-xs text-gray-500">
              {t('Buyers can still order it and you promise a date — for anything you import or restock on demand.')}
            </span>
          </span>
        </label>

        {preOrderEnabled && (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={label}>{t('Expected date')}</span>
              <input
                type="date"
                value={preOrderExpectedAt}
                onChange={(e) => setPreOrderExpectedAt(e.target.value)}
                className={field}
              />
              <span className="mt-1 block text-xs text-gray-500">
                {t('Shown to the buyer before they order. Leave empty if you cannot promise one yet.')}
              </span>
            </label>
            <label className="block">
              <span className={label}>{t('Advance to collect (৳)')}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={preOrderAdvanceTaka}
                onChange={(e) => setPreOrderAdvanceTaka(e.target.value)}
                placeholder="0"
                className={field}
              />
              <span className="mt-1 block text-xs text-gray-500">
                {t('A commitment filters out buyers who change their mind. 0 = none.')}
              </span>
            </label>
          </div>
        )}
      </div>

      <VariantEditor
        options={options}
        variants={variants}
        onChange={(next) => {
          setOptions(next.options);
          setVariants(next.variants);
        }}
      />

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium">Specifications</span>
          <button
            type="button"
            onClick={() => setSpecs((all) => [...all, { label: '', value: '' }])}
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            + Add row
          </button>
        </div>
        {specs.length === 0 && (
          <p className="text-sm text-gray-500">
            No specs yet — e.g. label “RAM”, value “16GB DDR4”.
          </p>
        )}
        <div className="space-y-2">
          {specs.map((spec, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={spec.label}
                onChange={(e) => setSpec(i, 'label', e.target.value)}
                placeholder="Label"
                className={`${field} w-40 flex-none`}
              />
              <input
                value={spec.value}
                onChange={(e) => setSpec(i, 'value', e.target.value)}
                placeholder="Value"
                className={field}
              />
              <button
                type="button"
                onClick={() => setSpecs((all) => all.filter((_, j) => j !== i))}
                className="flex-none rounded-md px-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                aria-label="Remove spec"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {busy ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
