'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';

interface ShopMe {
  slug: string;
  name: { bn: string; en: string };
  contactPhone: string;
}

/**
 * A printable A4 sheet for the counter, the packaging box, or a Facebook
 * photo post: scan → the shop's live catalogue. Everything outside the poster
 * is hidden at print time by the rules in globals.css.
 */
export default function PosterPage() {
  const { t } = useT();
  const [shop, setShop] = useState<ShopMe | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ShopMe>('/shops/me')
      .then(setShop)
      .catch(() => setError(t('Could not load your shop')));
  }, []);

  useEffect(() => {
    if (!shop) return;
    const url = `${window.location.origin}/s/${shop.slug}`;
    QRCode.toDataURL(url, { width: 900, margin: 1, errorCorrectionLevel: 'M' })
      .then(setQr)
      .catch(() => setError(t('Could not generate the QR code')));
  }, [shop]);

  if (error) {
    return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  }
  if (!shop) {
    return <p className="py-12 text-center text-sm text-slate-500">{t('Loading…')}</p>;
  }

  const storefrontUrl =
    typeof window === 'undefined' ? '' : `${window.location.origin}/s/${shop.slug}`;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-5 flex items-end justify-between gap-3">
        <div>
          <h1 className="font-grotesk text-2xl font-bold">{t('Shop QR poster')}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {t('Print it for the counter, or stick it on every parcel — a scan opens your live catalogue.')}
          </p>
        </div>
        <button
          onClick={() => window.print()}
          className="flex-none rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/30 hover:bg-blue-700"
        >
          {t('Print')}
        </button>
      </div>

      {/* The poster itself — the only thing that reaches paper. */}
      <div
        id="poster"
        className="mx-auto flex aspect-[1/1.414] w-full max-w-[640px] flex-col items-center justify-between rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm"
      >
        <div className="flex flex-col items-center gap-1">
          <p className="font-baloo text-[34px] font-bold leading-tight">{shop.name.bn}</p>
          <p className="font-grotesk text-sm uppercase tracking-[0.2em] text-slate-500">
            {shop.name.en}
          </p>
        </div>

        <div className="flex flex-col items-center gap-4">
          <p className="font-baloo text-xl font-bold text-slate-800">
            {t('Scan to see live prices')}
          </p>
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qr}
              alt="Shop QR code"
              className="h-64 w-64 rounded-xl border border-slate-200"
            />
          ) : (
            <div className="flex h-64 w-64 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-400">
              {t('Loading…')}
            </div>
          )}
          <p className="font-grotesk break-all text-xs text-slate-500">{storefrontUrl}</p>
        </div>

        <div className="flex flex-col items-center gap-1">
          <p className="text-sm text-slate-600">{t('Order or ask anything')}</p>
          <p className="font-baloo text-2xl font-bold">{shop.contactPhone}</p>
          <p className="font-grotesk mt-3 text-[10px] uppercase tracking-[0.14em] text-slate-400">
            Powered by F-commerce OS
          </p>
        </div>
      </div>
    </div>
  );
}
