import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { toBengaliDigits } from '@/lib/format';
import { PhoneIcon, TruckIcon } from '@/components/icons';

const API_URL =
  process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

interface Props {
  params: Promise<{ token: string }>;
}

type Status = 'requested' | 'pending' | 'shipped' | 'delivered' | 'returned' | 'cancelled';

interface Tracking {
  status: Status;
  placedAt: string;
  items: Array<{ name: string; variantLabel: string; qty: number }>;
  subtotalPoisha: number;
  courierPoisha: number;
  codDuePoisha: number;
  channel: 'courier' | 'pickup';
  deliveredAt: string | null;
  courierBooking: { provider: string; trackingCode: string; trackingUrl: string } | null;
  shop: {
    name: { bn: string; en: string };
    slug: string;
    contactPhone: string;
    whatsapp: string | null;
  };
}

export const metadata: Metadata = {
  title: 'Order status',
  // A tracking link is semi-private: shareable, but never indexed.
  robots: { index: false, follow: false },
};

async function getTracking(token: string): Promise<Tracking> {
  const res = await fetch(`${API_URL}/public/track/${encodeURIComponent(token)}`, {
    cache: 'no-store',
  });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Tracking failed: ${res.status}`);
  return res.json() as Promise<Tracking>;
}

/**
 * The buyer's own words for each step. A pickup order never sees a courier,
 * so it gets its own wording rather than being told a parcel was shipped.
 */
function stepsFor(channel: 'courier' | 'pickup'): Array<{ status: Status; label: string }> {
  return [
    { status: 'requested', label: 'Order পেয়েছি' },
    { status: 'pending', label: 'Confirm হয়েছে' },
    channel === 'pickup'
      ? { status: 'shipped', label: 'নেওয়ার জন্য তৈরি' }
      : { status: 'shipped', label: 'Courier-এ দেওয়া হয়েছে' },
    channel === 'pickup'
      ? { status: 'delivered', label: 'নেওয়া হয়েছে' }
      : { status: 'delivered', label: 'পৌঁছে গেছে' },
  ];
}

const ENDED: Partial<Record<Status, { title: string; body: string; tone: string }>> = {
  returned: {
    title: 'Order ফেরত গেছে',
    body: 'পণ্যটি দোকানে ফিরে গেছে। প্রয়োজনে দোকানে ফোন করুন।',
    tone: 'bg-red-50 text-red-800 border-red-200',
  },
  cancelled: {
    title: 'Order বাতিল হয়েছে',
    body: 'এই order আর প্রক্রিয়া করা হচ্ছে না। প্রশ্ন থাকলে দোকানে ফোন করুন।',
    tone: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const taka = (poisha: number) => `৳${toBengaliDigits(Math.round(poisha / 100).toLocaleString('en-US'))}`;

const dateFmt = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'long' });
function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dateFmt.format(d);
}

/**
 * Guest order tracking. Roughly nine in ten buyers check out without an
 * account and, before this, saw nothing after the confirmation screen —
 * which is what turns into "order kothay?" phone calls.
 */
export default async function TrackPage({ params }: Props) {
  const { token } = await params;
  const t = await getTracking(token);
  const ended = ENDED[t.status];
  const steps = stepsFor(t.channel);
  const currentStep = steps.findIndex((s) => s.status === t.status);

  return (
    <main className="mx-auto min-h-screen max-w-md bg-slate-50 px-4 py-8">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <p className="font-baloo text-lg font-bold">{t.shop.name.bn}</p>
          <p className="text-[12px] text-slate-500">
            {formatDate(t.placedAt)} · {t.channel === 'pickup' ? 'Pickup' : 'Courier'}
          </p>
        </div>

        <div className="px-5 py-5">
          {ended ? (
            <div className={`rounded-xl border px-4 py-3 ${ended.tone}`}>
              <p className="text-sm font-bold">{ended.title}</p>
              <p className="mt-0.5 text-[12px] leading-5">{ended.body}</p>
            </div>
          ) : (
            <ol className="flex flex-col gap-0">
              {steps.map((step, i) => {
                const done = i <= currentStep;
                const isNow = i === currentStep;
                return (
                  <li key={step.status} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span
                        className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-[11px] font-bold ${
                          done ? 'bg-green-600 text-white' : 'bg-slate-200 text-slate-400'
                        }`}
                      >
                        {done ? '✓' : i + 1}
                      </span>
                      {i < steps.length - 1 && (
                        <span className={`h-8 w-0.5 ${i < currentStep ? 'bg-green-600' : 'bg-slate-200'}`} />
                      )}
                    </div>
                    <span className={`pb-2 text-[13px] ${isNow ? 'font-bold text-slate-900' : done ? 'text-slate-600' : 'text-slate-400'}`}>
                      {step.label}
                      {isNow && step.status === 'delivered' && t.deliveredAt && (
                        <span className="block text-[11px] font-normal text-slate-500">
                          {formatDate(t.deliveredAt)}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {t.courierBooking && (
            <a
              href={t.courierBooking.trackingUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-[13px] font-semibold text-blue-800"
            >
              <TruckIcon size={15} stroke="#1d4ed8" />
              {t.courierBooking.provider} · {t.courierBooking.trackingCode}
            </a>
          )}

          <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-[13px]">
            {t.items.map((item, i) => (
              <p key={i} className="flex justify-between gap-3 py-0.5">
                <span className="text-slate-600">
                  {item.name}
                  {item.variantLabel ? ` (${item.variantLabel})` : ''} ×{toBengaliDigits(item.qty)}
                </span>
              </p>
            ))}
            <p className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-semibold">
              <span>{t.channel === 'pickup' ? 'মোট' : 'Cash on delivery'}</span>
              <span className="font-baloo">{taka(t.codDuePoisha)}</span>
            </p>
          </div>

          <div className="mt-4 flex gap-2">
            <a
              href={`tel:${t.shop.contactPhone}`}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-[13px] font-bold text-white"
            >
              <PhoneIcon size={14} stroke="#ffffff" />
              দোকানে ফোন
            </a>
            <Link
              href={`/s/${t.shop.slug}`}
              className="flex flex-1 items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-[13px] font-semibold text-slate-600"
            >
              আরো দেখুন
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
