'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useConfirm } from '@/components/ConfirmDialog';
import { formatDate, formatTaka, takaInputToPoisha } from '@/lib/format';

const CATEGORIES = [
  'courier',
  'packaging',
  'advertising',
  'rent',
  'salary',
  'utilities',
  'other',
] as const;
type Category = (typeof CATEGORIES)[number];

interface Expense {
  id: string;
  category: Category;
  amountPoisha: number;
  note: string;
  spentAt: string;
}

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

/** Today in the seller's timezone, for the date input. */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * Running costs. Buy price already sits on the product, so this is the spend
 * that decides whether a good month was actually profitable: courier bills,
 * packaging, boosting, rent.
 */
export default function ExpensesPage() {
  const { t } = useT();
  const { confirm, dialog } = useConfirm();
  const [rows, setRows] = useState<Expense[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [category, setCategory] = useState<Category>('courier');
  const [amountTk, setAmountTk] = useState('');
  const [note, setNote] = useState('');
  const [spentAt, setSpentAt] = useState(today());

  const load = useCallback(async () => {
    try {
      setRows(await api<Expense[]>('/expenses'));
    } catch {
      setError(t('Could not load'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/expenses', {
        method: 'POST',
        body: {
          category,
          amountPoisha: takaInputToPoisha(amountTk || '0'),
          note: note.trim(),
          // Midday keeps the cost on the chosen day in every timezone.
          spentAt: new Date(`${spentAt}T12:00:00`).toISOString(),
        },
      });
      setAmountTk('');
      setNote('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: Expense) {
    if (!(await confirm(t('Delete this expense?'), { danger: true }))) return;
    try {
      await api(`/expenses/${row.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  const total = (rows ?? []).reduce((sum, r) => sum + r.amountPoisha, 0);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5">
        <h1 className="font-grotesk text-2xl font-bold">{t('Expenses')}</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {t('Courier bills, packaging, boosting — what it costs to run the shop. Buy prices live on the products.')}
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <form
        onSubmit={add}
        className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4"
      >
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">{t('Category')}</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
            className={field}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">{t('Amount (৳)')}</span>
          <input
            required
            type="number"
            min="0"
            step="0.01"
            value={amountTk}
            onChange={(e) => setAmountTk(e.target.value)}
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">{t('Date')}</span>
          <input
            type="date"
            value={spentAt}
            max={today()}
            onChange={(e) => setSpentAt(e.target.value || today())}
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">{t('What for')}</span>
          <input
            required
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('e.g. Steadfast October bill')}
            className={field}
          />
        </label>
        <div className="sm:col-span-4">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? t('Saving…') : t('Add expense')}
          </button>
        </div>
      </form>

      {rows === null ? (
        <p className="py-10 text-center text-sm text-slate-500">{t('Loading…')}</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          {t('No expenses recorded yet.')}
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <span className="text-sm font-semibold">{t('Recent')}</span>
            <span className="font-baloo text-lg font-bold text-red-700">
              −{formatTaka(total)}
            </span>
          </div>
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-3">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                      {t(r.category)}
                    </span>
                  </td>
                  <td className="py-3 text-slate-700">{r.note}</td>
                  <td className="py-3 text-[12px] text-slate-500">{formatDate(r.spentAt)}</td>
                  <td className="py-3 font-baloo font-bold">{formatTaka(r.amountPoisha)}</td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => remove(r)}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      {t('Delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog}
    </div>
  );
}
