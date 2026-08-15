'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { QrModal } from '@/components/QrModal';
import type { UnitGrade, UsedUnit } from '@/lib/types';

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

const emptyUnit = {
  healthPercent: '95',
  grade: 'A' as UnitGrade,
  testNotes: '',
  warrantyStart: '',
};

export function UnitsPanel({
  productId,
  productName,
  units,
  onChange,
}: {
  productId: string;
  productName: string;
  units: UsedUnit[];
  onChange: () => void;
}) {
  const [qrUnit, setQrUnit] = useState<UsedUnit | null>(null);
  const [form, setForm] = useState(emptyUnit);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function startEdit(unit: UsedUnit) {
    setEditingId(unit.id);
    setShowForm(true);
    setForm({
      healthPercent: String(unit.healthPercent),
      grade: unit.grade,
      testNotes: unit.testNotes ?? '',
      warrantyStart: unit.warrantyStart ? unit.warrantyStart.slice(0, 10) : '',
    });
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
    };
    try {
      if (editingId) {
        await api(`/units/${editingId}`, { method: 'PATCH', body });
      } else {
        await api(`/products/${productId}/units`, { method: 'POST', body });
      }
      setForm(emptyUnit);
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

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-6">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="font-semibold">Pre-owned units</h2>
          <p className="text-sm text-gray-500">
            One entry per physical unit — powers the /v/ verification page (Week 3).
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v);
            setEditingId(null);
            setForm(emptyUnit);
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
              <th className="py-2 pr-4">Warranty start</th>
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
                  {unit.warrantyStart ? unit.warrantyStart.slice(0, 10) : '—'}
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
