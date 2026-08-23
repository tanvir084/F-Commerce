'use client';

import { useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError } from '@/lib/api';
import { poishaToTakaInput, takaInputToPoisha } from '@/lib/format';
import { ShieldIcon } from '@/components/icons';

export interface RtoShieldRule {
  enabled: boolean;
  applyTo: 'high' | 'watch' | 'all';
  requireOtp: boolean;
  advancePoisha: number;
}

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

/**
 * RTO shield settings. The copy leans on the one number sellers feel in
 * their pocket: a failed COD delivery costs ৳100–200 in two-way courier fees
 * and a week of stuck stock.
 */
export function RtoShieldPanel({
  initial,
  hasAdvanceNumbers,
  crossCourierCheck,
}: {
  initial: RtoShieldRule;
  /** Whether bKash/Nagad numbers are set — an advance rule is useless without them. */
  hasAdvanceNumbers: boolean;
  /** Platform-level cross-courier lookup is live. Off = shop history only. */
  crossCourierCheck: boolean;
}) {
  const { t } = useT();
  const [rule, setRule] = useState<RtoShieldRule>(initial);
  const [advanceTk, setAdvanceTk] = useState(
    initial.advancePoisha > 0 ? poishaToTakaInput(initial.advancePoisha) : '',
  );
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const advancePoisha = takaInputToPoisha(advanceTk || '0');
  const asksNothing = rule.enabled && !rule.requireOtp && advancePoisha <= 0;

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api('/shops/me', {
        method: 'PATCH',
        body: { rtoShield: { ...rule, advancePoisha } },
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <ShieldIcon size={16} stroke="#b45309" strokeWidth={2.4} />
            {t('RTO shield')}
          </h2>
          <p className="mt-0.5 text-sm text-gray-500">
            {t(
              'Make risky buyers confirm before you book a courier. A failed delivery costs ৳100–200 in two-way fees; ordinary buyers never see this step.',
            )}
          </p>
        </div>
        <label className="flex flex-none cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={rule.enabled}
            onChange={(e) => setRule({ ...rule, enabled: e.target.checked })}
            className="h-4 w-4 accent-amber-600"
          />
          {rule.enabled ? t('On') : t('Off')}
        </label>
      </div>

      <div className={`mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 ${rule.enabled ? '' : 'opacity-50'}`}>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t('Who has to confirm')}</span>
          <select
            value={rule.applyTo}
            disabled={!rule.enabled}
            onChange={(e) => setRule({ ...rule, applyTo: e.target.value as RtoShieldRule['applyTo'] })}
            className={field}
          >
            <option value="high">{t('High-risk phones only (returned more than they received)')}</option>
            <option value="watch">{t('Any phone with a past return or cancel')}</option>
            <option value="all">{t('Every storefront order')}</option>
          </select>
          <span className="mt-1 block text-xs text-gray-500">
            {crossCourierCheck
              ? t('Risk combines this shop’s own order history with a cross-courier lookup of the phone number.')
              : t('Risk is judged from this shop’s own order history with that phone number.')}
          </span>
        </label>

        <div className="flex flex-col gap-3">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={rule.requireOtp}
              disabled={!rule.enabled}
              onChange={(e) => setRule({ ...rule, requireOtp: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-blue-600"
            />
            <span className="flex flex-col">
              <span className="text-sm font-medium">{t('Require an SMS code')}</span>
              <span className="text-xs text-gray-500">
                {t('A 6-digit code goes to the number on the order; proves the phone is real and in their hand.')}
              </span>
            </span>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t('Require an advance (৳)')}</span>
            <input
              type="number"
              min="0"
              step="1"
              value={advanceTk}
              disabled={!rule.enabled}
              onChange={(e) => setAdvanceTk(e.target.value)}
              placeholder="0"
              className={field}
            />
            <span className="mt-1 block text-xs text-gray-500">
              {hasAdvanceNumbers
                ? t('The buyer sends it by bKash/Nagad and submits the transaction ID. 0 = off.')
                : t('Set your bKash/Nagad numbers above first — buyers need somewhere to send it.')}
            </span>
          </label>
        </div>
      </div>

      {asksNothing && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t('Turn on the SMS code, an advance, or both — otherwise there is nothing for the buyer to confirm.')}
        </p>
      )}
      {error && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          disabled={busy || asksNothing}
          onClick={save}
          className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? t('Saving…') : t('Save')}
        </button>
        {saved && <span className="text-sm font-medium text-green-600">{t('Saved ✓')}</span>}
      </div>
    </section>
  );
}
