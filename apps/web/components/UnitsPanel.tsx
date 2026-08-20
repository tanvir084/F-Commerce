'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { QrModal } from '@/components/QrModal';
import { CameraIcon, XIcon } from '@/components/icons';
import { formatDate, formatWarranty } from '@/lib/format';
import { useT } from '@/lib/i18n';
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

const emptyUnit = {
  healthPercent: '95',
  grade: 'A' as UnitGrade,
  testNotes: '',
  warrantyStart: '',
  warrantyValue: '',
  warrantyUnit: 'months' as WarrantyUnit,
};

export function UnitsPanel({
  productId,
  productName,
  defaultWarrantyMonths,
  defaultWarrantyUnit = 'months',
  units,
  onChange,
}: {
  productId: string;
  productName: string;
  defaultWarrantyMonths: number;
  defaultWarrantyUnit?: 'days' | 'months' | 'years';
  units: UsedUnit[];
  onChange: () => void;
}) {
  const { t } = useT();
  const [qrUnit, setQrUnit] = useState<UsedUnit | null>(null);
  const [form, setForm] = useState(emptyUnit);
  const [serials, setSerials] = useState<SerialRow[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const editingUnit = editingId ? units.find((u) => u.id === editingId) : null;

  function startEdit(unit: UsedUnit) {
    setEditingId(unit.id);
    setShowForm(true);
    setForm({
      healthPercent: String(unit.healthPercent),
      grade: unit.grade,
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
      healthPercent: parseInt(form.healthPercent, 10),
      grade: form.grade,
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
    if (!confirm(`Delete unit ${unit.publicSlug}?`)) return;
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
          <h2 className="font-semibold">Pre-owned units</h2>
          <p className="text-sm text-gray-500">
            One entry per physical unit — powers the /v/ verification page.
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
          {showForm ? 'Close' : '+ Add unit'}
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
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Health %</span>
            <input
              required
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
              onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value as UnitGrade }))}
              className={field}
            >
              <option value="A">A — like new</option>
              <option value="B">B — light wear</option>
              <option value="C">C — visible wear</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Warranty start</span>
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
            <span className="mb-1 block text-sm font-medium">Test notes</span>
            <textarea
              rows={2}
              value={form.testNotes}
              onChange={(e) => setForm((f) => ({ ...f, testNotes: e.target.value }))}
              placeholder="e.g. CrystalDiskInfo 98%, all ports tested, 24h burn-in OK"
              className={field}
            />
          </label>

          {/* Serial / identification numbers — one row per component in a combo */}
          <div className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">
              Serial / identification numbers
              <span className="ml-1 font-normal text-gray-400">
                — one row per component for combos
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
                + Add serial
              </button>
            )}
          </div>

          {/* Photos of this exact unit — available once the unit exists */}
          <div className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">
              Unit photos
              <span className="ml-1 font-normal text-gray-400">
                — the exact physical unit, shown on the verification page (max 4)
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
              <p className="text-sm text-gray-400">Save the unit first, then add photos.</p>
            )}
          </div>

          <div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? 'Saving…' : editingId ? 'Update unit' : 'Add unit'}
            </button>
          </div>
        </form>
      )}

      {units.length === 0 ? (
        <p className="text-sm text-gray-500">No units recorded for this product.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-gray-500">
            <tr>
              <th className="py-2 pr-4">Health</th>
              <th className="py-2 pr-4">Grade</th>
              <th className="py-2 pr-4">Warranty</th>
              <th className="py-2 pr-4">Serials</th>
              <th className="py-2 pr-4">Photos</th>
              <th className="py-2 pr-4">Verification slug</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {units.map((unit) => (
              <tr key={unit.id}>
                <td className="py-2 pr-4 font-medium">{unit.healthPercent}%</td>
                <td className="py-2 pr-4">{unit.grade}</td>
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
                    Edit
                  </button>
                  <button
                    onClick={() => remove(unit)}
                    className="font-medium text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {qrUnit && (
        <QrModal
          publicSlug={qrUnit.publicSlug}
          productName={productName}
          onClose={() => setQrUnit(null)}
        />
      )}
    </section>
  );
}
