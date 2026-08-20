'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { formatDate } from '@/lib/format';

interface Review {
  id: string;
  productId: string;
  rating: number;
  text: string | null;
  buyerName: string;
  phoneMasked: string;
  hidden: boolean;
  createdAt: string;
}

function Stars({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} width="14" height="14" viewBox="0 0 24 24">
          <path
            d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"
            fill={n <= value ? '#f59e0b' : 'none'}
            stroke="#f59e0b"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  );
}

export default function ReviewsPage() {
  const { t } = useT();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setReviews(await api<Review[]>('/reviews'));
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not load'));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function setHidden(id: string, hidden: boolean) {
    try {
      await api(`/reviews/${id}`, { method: 'PATCH', body: { hidden } });
      refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-grotesk text-2xl font-bold">{t('Reviews')}</h1>
      <p className="mt-0.5 text-sm text-slate-500">
        {t('Reviews can only be written by phones that actually ordered — you can hide one, never write one.')}
      </p>

      {error && (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <div className="mt-5 flex flex-col gap-2.5">
        {reviews === null ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {t('Loading…')}
          </p>
        ) : reviews.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            {t('No reviews yet')}
          </p>
        ) : (
          reviews.map((review) => (
            <div
              key={review.id}
              className={`rounded-2xl border bg-white p-4 shadow-sm ${
                review.hidden ? 'border-slate-200 opacity-60' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <Stars value={review.rating} />
                <span className="text-sm font-semibold">{review.buyerName}</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {review.phoneMasked}
                </span>
                <span className="rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-bold text-green-700">
                  {t('Verified buyer')}
                </span>
                {review.hidden && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    {t('Hidden')}
                  </span>
                )}
                <span className="ml-auto text-[11px] text-slate-400">
                  {formatDate(review.createdAt)}
                </span>
              </div>
              {review.text && (
                <p className="mt-1.5 text-[13px] leading-5 text-slate-700">{review.text}</p>
              )}
              <button
                onClick={() => setHidden(review.id, !review.hidden)}
                className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
              >
                {review.hidden ? t('Show') : t('Hide')}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
