'use client';

import { useState } from 'react';
import { api, ApiError, revalidateStorefront } from '@/lib/api';
import { useT } from '@/lib/i18n';

export interface DayHours {
  closed: boolean;
  openMinute: number;
  closeMinute: number;
}

export interface ShopHours {
  enabled: boolean;
  days: DayHours[];
  acceptOrdersWhenClosed: boolean;
}

/** Sunday first — the local week, not the American one. */
const DAY_NAMES = [
  'রবি',
  'সোম',
  'মঙ্গল',
  'বুধ',
  'বৃহঃ',
  'শুক্র',
  'শনি',
];

export const DEFAULT_HOURS: ShopHours = {
  enabled: false,
  days: Array.from({ length: 7 }, () => ({
    closed: false,
    openMinute: 10 * 60,
    closeMinute: 22 * 60,
  })),
  acceptOrdersWhenClosed: true,
};

/** "09:30" ⇄ minutes — what `<input type="time">` speaks. */
function toTimeValue(minute: number): string {
  const hh = Math.floor(minute / 60);
  const mm = minute % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function fromTimeValue(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const minute = Number(match[1]) * 60 + Number(match[2]);
  return minute >= 0 && minute <= 1439 ? minute : null;
}

/**
 * When the shop trades. Off by default and never inferred — a shop that has
 * not set hours must keep behaving exactly as it did before this existed.
 */
export function OpeningHoursPanel({
  slug,
  initial,
}: {
  slug: string;
  initial: ShopHours;
}) {
  const { t } = useT();
  const [hours, setHours] = useState<ShopHours>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function patchDay(index: number, patch: Partial<DayHours>) {
    setHours((h) => ({
      ...h,
      days: h.days.map((d, i) => (i === index ? { ...d, ...patch } : d)),
    }));
  }

  /** Copy the first open day across the week — the common case is one schedule. */
  function applyToAll() {
    const source = hours.days.find((d) => !d.closed) ?? hours.days[0];
    setHours((h) => ({
      ...h,
      days: h.days.map((d) =>
        d.closed
          ? d
          : { ...d, openMinute: source.openMinute, closeMinute: source.closeMinute },
      ),
    }));
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api('/shops/me', { method: 'PATCH', body: { hours } });
      await revalidateStorefront(slug);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-grotesk text-lg font-bold">{t('Opening hours')}</h2>
          <p className="mt-1 text-sm text-gray-500">
            {t('Buyers see whether you are open, and when you open next.')}
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={hours.enabled}
            onChange={(e) => setHours((h) => ({ ...h, enabled: e.target.checked }))}
            className="h-4 w-4"
          />
          {t('On')}
        </label>
      </div>

      {hours.enabled && (
        <>
          <div className="mt-4 space-y-2">
            {hours.days.map((day, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-14 shrink-0 font-medium">{DAY_NAMES[index]}</span>
                <label className="flex items-center gap-1.5 text-xs text-gray-500">
                  <input
                    type="checkbox"
                    checked={day.closed}
                    onChange={(e) => patchDay(index, { closed: e.target.checked })}
                    className="h-3.5 w-3.5"
                  />
                  {t('Closed')}
                </label>
                {!day.closed && (
                  <>
                    <input
                      type="time"
                      value={toTimeValue(day.openMinute)}
                      onChange={(e) => {
                        const minute = fromTimeValue(e.target.value);
                        if (minute !== null) patchDay(index, { openMinute: minute });
                      }}
                      className="rounded-md border border-gray-300 px-2 py-1"
                    />
                    <span className="text-gray-400">—</span>
                    <input
                      type="time"
                      value={toTimeValue(day.closeMinute)}
                      onChange={(e) => {
                        const minute = fromTimeValue(e.target.value);
                        if (minute !== null) patchDay(index, { closeMinute: minute });
                      }}
                      className="rounded-md border border-gray-300 px-2 py-1"
                    />
                    {/* A window that ends at or before it starts runs overnight —
                        say so, rather than letting it look like a mistake. */}
                    {day.closeMinute <= day.openMinute && (
                      <span className="text-xs text-gray-400">{t('overnight')}</span>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={applyToAll}
            className="mt-3 text-sm font-medium text-blue-600 hover:underline"
          >
            {t('Use the same times every open day')}
          </button>

          <label className="mt-4 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={hours.acceptOrdersWhenClosed}
              onChange={(e) =>
                setHours((h) => ({ ...h, acceptOrdersWhenClosed: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4"
            />
            <span>
              {t('Keep taking orders while closed')}
              <span className="mt-0.5 block text-xs text-gray-500">
                {t('Leave this on if you ship the next morning. Turn it off only if a late order is one you cannot fulfil.')}
              </span>
            </span>
          </label>
        </>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? t('Saving…') : t('Save')}
        </button>
        {saved && <span className="text-sm font-medium text-green-600">{t('Saved ✓')}</span>}
      </div>
    </section>
  );
}
