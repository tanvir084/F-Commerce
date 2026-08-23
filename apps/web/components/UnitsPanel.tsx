'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { QrModal } from '@/components/QrModal';
import { CameraIcon, XIcon } from '@/components/icons';
import { formatDate, formatWarranty } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useFeatures } from '@/lib/shop-features';
import { useConfirm } from '@/components/ConfirmDialog';
import type { UnitGrade, UsedUnit } from '@/lib/types';

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

interface SerialRow {
  label: string;
  value: string;
}

type WarrantyUnit = 'days' | 'months' | 'years';

/** Serial column: one value inline, several summarised. */
function SerialCell({ serials }: { serials?: Array<{ label: string; value: string }> }) {
  const rows = serials ?? [];
  if (rows.length === 0) return <span className="text-gray-400">—</span>;
  if (rows.length === 1) return <span>{rows[0].value}</span>;
  return <span title={rows.map((r) => `${r.label || 'Serial'}: ${r.value}`).join('\n')}>
    {rows.length} serials
  </span>;
}

function PhotoCell({ count }: { count: number }) {
  if (count === 0) return <span className="text-gray-400">—</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <CameraIcon size={13} stroke="#64748b" />
      {count}
    </span>
  );
}

/** Just enough of an order for a seller to recognise which sale it was. */
interface OrderChoice {
  id: string;
  buyerName: string;
  buyerPhone: string;
  status: string;
  placedAt: string | null;
}

const emptyUnit = {
  orderId: '',
  healthPercent: '',
  grade: '' as '' | UnitGrade,
  testNotes: '',
  warrantyStart: '',
  warrantyValue: '',
  warrantyUnit: 'months' as WarrantyUnit,
};

/**
 * QR-tagged units of one product. Every product can have them — a new router
 * with a serial and a warranty start is just as worth verifying as a graded
 * second-hand one — so health and grade are asked for only where they mean
 * something.
 */
export function UnitsPanel({
  productId,
  productName,
  condition,
  defaultWarrantyMonths,
  defaultWarrantyUnit = 'months',
  units,
  onChange,
}: {
  productId: string;
  productName: string;
  condition: 'new' | 'pre-owned';
  defaultWarrantyMonths: number;
  defaultWarrantyUnit?: 'days' | 'months' | 'years';
  units: UsedUnit[];
  onChange: () => void;
}) {
  const { t } = useT();
  const features = useFeatures();
  const { confirm, dialog } = useConfirm();
  // Grading is a second-hand concept; a new unit carries serial + warranty.
  const graded = features.condition && condition === 'pre-owned';
  // Some units may be graded even if this product is new (condition changed
  // after the fact), so the table follows the data, not just the product.
  const showGrading = graded || units.some((u) => u.grade || u.healthPercent !== null);
  const [qrUnit, setQrUnit] = useState<UsedUnit | null>(null);
  const [form, setForm] = useState(emptyUnit);
  const [serials, setSerials] = useState<SerialRow[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  // Loaded only while the form is open — most visits to this page never
  // link a unit, and a shop can have a long order history.
  const [orders, setOrders] = useState<OrderChoice[]>([]);

  useEffect(() => {
    if (!showForm) return;
    let live = true;
    api<OrderChoice[]>(`/products/${productId}/orders`)
      .then((rows) => {
        if (live) setOrders(rows);
      })
      // A picker that fails to load must not block saving the unit itself.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [showForm, productId]);

  const editingUnit = editingId ? units.find((u) => u.id === editingId) : null;

  function startEdit(unit: UsedUnit) {
    setEditingId(unit.id);
    setShowForm(true);
    setForm({
      orderId: unit.orderId ?? '',
      healthPercent: unit.healthPercent === null ? '' : String(unit.healthPercent),
      grade: unit.grade ?? '',
      testNotes: unit.testNotes ?? '',
      warrantyStart: unit.warrantyStart ? unit.warrantyStart.slice(0, 10) : '',
      warrantyValue: unit.warrantyOverride ? String(unit.warrantyOverride.value) : '',
      warrantyUnit: unit.warrantyOverride?.unit ?? 'months',
    });
    setSerials((unit.serials ?? []).map((s) => ({ ...s })));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const body = {
      // null unlinks; undefined leaves whatever link is already there.
      orderId: form.orderId || (editingId ? null : undefined),
      // Omitted entirely for an ungraded unit — not sent as 0/"A".
      healthPercent:
        form.healthPercent.trim() === '' ? undefined : parseInt(form.healthPercent, 10),
      grade: form.grade || undefined,
      testNotes: form.testNotes.trim() || undefined,
      warrantyStart: form.warrantyStart || undefined,
      // blank = follow the product default; a number = per-unit override
      warrantyOverride:
        form.warrantyValue.trim() === ''
          ? null
          : { value: parseInt(form.warrantyValue, 10), unit: form.warrantyUnit },
      serials: serials
        .filter((s) => s.value.trim())
        .map((s) => ({ label: s.label.trim(), value: s.value.trim() })),
    };
    try {
      if (editingId) {
        await api(`/units/${editingId}`, { method: 'PATCH', body });
      } else {
        await api(`/products/${productId}/units`, { method: 'POST', body });
      }
      setForm(emptyUnit);
      setSerials([]);
      setEditingId(null);
      setShowForm(false);
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the unit');
    } finally {
      setBusy(false);
    }
  }

  async function remove(unit: UsedUnit) {
    if (!(await confirm(t('Delete this unit?'), { danger: true }))) return;
    try {
      await api(`/units/${unit.id}`, { method: 'DELETE' });
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the unit');
    }
  }

  async function uploadPhoto(file: File) {
    if (!editingId) return;
    setError(null);
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    try {
      await api(`/units/${editingId}/images`, { method: 'POST', formData });
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto(key: string) {
    if (!editingId) return;
    try {
      await api(`/units/${editingId}/images?key=${encodeURIComponent(key)}`, {
        method: 'DELETE',
      });
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
    }
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="font-semibold">
            {features.warranty ? t('Warranty QR units') : t('Verification QR units')}
          </h2>
          <p className="text-sm text-gray-500">
            {t(
              'One entry per physical unit — each gets its own QR sticker and /v/ verification page.',
            )}
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v);
            setEditingId(null);
            setForm(emptyUnit);
            setSerials([]);
          }}
          className="rounded-md bg-gray-100 px-3 py-1.5 text-sm font-medium hover:bg-gray-200"
        >
          {showForm ? t('Close') : t('+ Add unit')}
        </button>
      </div>

      {error && (
        <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {showForm && (
        <form
          onSubmit={submit}
          className="mb-4 grid grid-cols-1 gap-3 rounded-lg bg-gray-50 p-4 sm:grid-cols-2"
        >
          {showGrading && (
            <>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">
                  Health %
                  <span className="ml-1 font-normal text-gray-400">— {t('optional')}</span>
                </span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={form.healthPercent}
                  onChange={(e) => setForm((f) => ({ ...f, healthPercent: e.target.value }))}
                  className={field}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Grade</span>
                <select
                  value={form.grade}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, grade: e.target.value as '' | UnitGrade }))
                  }
                  className={field}
                >
                  <option value="">{t('Not graded')}</option>
                  <option value="A">A — like new</option>
                  <option value="B">B — light wear</option>
                  <option value="C">C — visible wear</option>
                </select>
              </label>
            </>
          )}
          <label className="block">
            <span className="mb-1 block text-sm font-medium">
              {t('Sold on order')}
              <span className="ml-1 font-normal text-gray-400">
                — {t('warranty starts itself on delivery')}
              </span>
            </span>
            <select
              value={form.orderId}
              onChange={(e) => setForm((f) => ({ ...f, orderId: e.target.value }))}
              className={field}
            >
              <option value="">{t('Not sold yet')}</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.buyerName} · {o.buyerPhone}
                  {o.placedAt ? ` · ${formatDate(o.placedAt)}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">
              {t('Warranty start')}
              <span className="ml-1 font-normal text-gray-400">
                — {t('blank = starts on delivery')}
              </span>
            </span>
            <input
              type="date"
              value={form.warrantyStart}
              onChange={(e) => setForm((f) => ({ ...f, warrantyStart: e.target.value }))}
              className={field}
            />
          </label>
          <div className="block">
            <span className="mb-1 block text-sm font-medium">
              Warranty
              <span className="ml-1 font-normal text-gray-400">
                — {t('blank = product default')} ({formatWarranty(defaultWarrantyMonths, defaultWarrantyUnit)})
              </span>
            </span>
            <div className="flex gap-2">
              <input
                type="number"
                min="0"
                max="3650"
                step="1"
                value={form.warrantyValue}
                onChange={(e) => setForm((f) => ({ ...f, warrantyValue: e.target.value }))}
                placeholder={`${defaultWarrantyMonths}`}
                className={field}
              />
              <select
                value={form.warrantyUnit}
                onChange={(e) =>
                  setForm((f) => ({ ...f, warrantyUnit: e.target.value as WarrantyUnit }))
                }
                className={`${field} w-28 flex-none`}
              >
                <option value="days">days</option>
                <option value="months">months</option>
                <option value="years">years</option>
              </select>
            </div>
          </div>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">
              {showGrading ? t('Test notes') : t('Notes')}
            </span>
            <textarea
              rows={2}
              value={form.testNotes}
              onChange={(e) => setForm((f) => ({ ...f, testNotes: e.target.value }))}
              placeholder={
                showGrading
                  ? 'e.g. CrystalDiskInfo 98%, all ports tested, 24h burn-in OK'
                  : t('e.g. sealed box, invoice #1042')
              }
              className={field}
            />
          </label>

          {/* Serial / identification numbers — one row per component in a combo */}
          <div className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">
              {t('Serial / identification numbers')}
              <span className="ml-1 font-normal text-gray-400">
                — {t('one row per component for combos')}
              </span>
            </span>
            <div className="flex flex-col gap-2">
              {serials.map((row, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    value={row.label}
                    onChange={(e) =>
                      setSerials((rows) =>
                        rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)),
                      )
                    }
                    placeholder="Component (e.g. CPU) — optional"
                    maxLength={40}
                    className={`${field} w-48 flex-none`}
                  />
                  <input
                    value={row.value}
                    onChange={(e) =>
                      setSerials((rows) =>
                        rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)),
                      )
                    }
                    placeholder="Serial / identification number"
                    maxLength={80}
                    className={field}
                  />
                  <button
                    type="button"
                    onClick={() => setSerials((rows) => rows.filter((_, j) => j !== i))}
                    className="flex-none rounded-md px-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                    aria-label="Remove serial"
                  >
                    <XIcon size={14} />
                  </button>
                </div>
              ))}
            </div>
            {serials.length < 10 && (
              <button
                type="button"
                onClick={() => setSerials((rows) => [...rows, { label: '', value: '' }])}
                className="mt-2 text-sm font-medium text-blue-600 hover:underline"
              >
                + {t('Add serial')}
              </button>
            )}
          </div>

          {/* Photos of this exact unit — available once the unit exists */}
          <div className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">
              {t('Unit photos')}
              <span className="ml-1 font-normal text-gray-400">
                — {t('the exact physical unit, shown on the verification page (max 4)')}
              </span>
            </span>
            {editingUnit ? (
              <div className="flex flex-wrap items-center gap-2">
                {(editingUnit.images ?? []).map((img) => (
                  <span key={img.key} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt="Unit photo"
                      className="h-20 w-20 rounded-lg border border-gray-200 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removePhoto(img.key)}
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white"
                      aria-label="Remove photo"
                    >
                      <XIcon size={11} strokeWidth={3} stroke="#ffffff" />
                    </button>
                  </span>
                ))}
                {(editingUnit.images ?? []).length < 4 && (
                  <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-gray-300 text-2xl text-gray-400 hover:border-blue-400 hover:text-blue-500">
                    {uploading ? '…' : '+'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadPhoto(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
            ) : (
              <p className="text-sm text-gray-400">{t('Save the unit first, then add photos.')}</p>
            )}
          </div>

          <div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? t('Saving…') : editingId ? t('Update unit') : t('Add unit')}
            </button>
          </div>
        </form>
      )}

      {units.length === 0 ? (
        <p className="text-sm text-gray-500">
          {t('No units recorded for this product.')}
        </p>
      ) : (
        <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="text-xs uppercase text-gray-500">
            <tr>
              {showGrading && <th className="py-2 pr-4">{t('Health')}</th>}
              {showGrading && <th className="py-2 pr-4">{t('Grade')}</th>}
              <th className="py-2 pr-4">{t('Warranty')}</th>
              <th className="py-2 pr-4">{t('Serials')}</th>
              <th className="py-2 pr-4">{t('Photos')}</th>
              <th className="py-2 pr-4">{t('Verification slug')}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {units.map((unit) => (
              <tr key={unit.id}>
                {showGrading && (
                  <td className="py-2 pr-4 font-medium">
                    {unit.healthPercent === null ? (
                      <span className="text-gray-400">—</span>
                    ) : (
                      `${unit.healthPercent}%`
                    )}
                  </td>
                )}
                {showGrading && (
                  <td className="py-2 pr-4">
                    {unit.grade ?? <span className="text-gray-400">—</span>}
                  </td>
                )}
                <td className="py-2 pr-4 text-gray-600">
                  {unit.warrantyOverride ? (
                    <span className="font-medium text-blue-700">
                      {formatWarranty(
                        unit.warrantyOverride.value,
                        unit.warrantyOverride.unit,
                      )}{' '}
                      ({t('custom')})
                    </span>
                  ) : (
                    formatWarranty(defaultWarrantyMonths, defaultWarrantyUnit)
                  )}
                  {unit.warrantyStart ? ` · ${formatDate(unit.warrantyStart)}` : ''}
                  {/* Linked but not yet delivered: the seller can see the
                      warranty is queued rather than missing. */}
                  {unit.orderId && !unit.warrantyStart && (
                    <span className="ml-1 text-xs text-gray-400">
                      ({t('blank = starts on delivery')})
                    </span>
                  )}
                </td>
                <td className="py-2 pr-4 font-mono text-xs text-gray-600">
                  <SerialCell serials={unit.serials} />
                </td>
                <td className="py-2 pr-4 text-gray-600">
                  <PhotoCell count={(unit.images ?? []).length} />
                </td>
                <td className="py-2 pr-4 font-mono text-xs text-gray-600">
                  {unit.publicSlug}
                </td>
                <td className="py-2 text-right">
                  <button
                    onClick={() => setQrUnit(unit)}
                    className="mr-3 font-medium text-gray-700 hover:underline"
                  >
                    QR
                  </button>
                  <button
                    onClick={() => startEdit(unit)}
                    className="mr-3 font-medium text-blue-600 hover:underline"
                  >
                    {t('Edit')}
                  </button>
                  <button
                    onClick={() => remove(unit)}
                    className="font-medium text-red-600 hover:underline"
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

      {qrUnit && (
        <QrModal
          publicSlug={qrUnit.publicSlug}
          productName={productName}
          onClose={() => setQrUnit(null)}
        />
      )}
      {dialog}
    </section>
  );
}
