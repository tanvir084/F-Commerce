import type { Metadata } from 'next';
import Link from 'next/link';
import { getVerification } from '@/lib/public-api';
import { toBengaliDigits } from '@/lib/format';
import { warrantyHeadline, warrantyUnitLabel } from '@/lib/warranty';
import { PhoneIcon, ShieldCheckIcon, XIcon } from '@/components/icons';

interface Props {
  params: Promise<{ publicSlug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { publicSlug } = await params;
  const { product, shop } = await getVerification(publicSlug);
  return {
    title: `Verified unit — ${product.name}`,
    description: `${shop.name.bn} verified unit: ${product.name}. Serial, warranty and condition on record.`,
    robots: { index: false }, // verification links are semi-private
  };
}

const dateFmt = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'long' });

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  // Intl throws RangeError on an invalid date — this page is printed on a
  // QR sticker, it must render whatever the data looks like.
  return Number.isNaN(date.getTime()) ? '—' : dateFmt.format(date);
}

const GRADE_MEANINGS: Record<string, string> = {
  A: 'like new',
  B: 'light wear',
  C: 'visible wear',
};

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default async function VerificationPage({ params }: Props) {
  const { publicSlug } = await params;
  const { unit, product, shop, warrantyExclusions } = await getVerification(publicSlug);
  // Defensive defaults: a cached API response from before a deploy may lack
  // newer fields — a public trust page must render regardless.
  const serials = unit.serials ?? [];
  const photos = unit.images ?? [];
  const warranty = unit.warranty ?? { value: product.warrantyMonths, unit: 'months' as const };
  // A shop can sell verified used goods without offering any warranty; then
  // the timeline and the exclusion list are noise, not trust.
  const showWarranty = shop.features?.warranty !== false;
  const exclusions = showWarranty ? (warrantyExclusions ?? []) : [];

  // A unit sold as new is never graded — the page then leads with the serial
  // and warranty instead of a health ring.
  const health = typeof unit.healthPercent === 'number' ? unit.healthPercent : null;
  const grade = unit.grade ?? null;
  const healthColor = health === null || health >= 90 ? '#22c55e' : health >= 70 ? '#f59e0b' : '#ef4444';
  const ringDash = ((health ?? 0) * RING_CIRCUMFERENCE) / 100;

  // Prefer the API's verdict — it is computed against the server clock, so a
  // phone set to the wrong date cannot make a live warranty read as expired.
  // The local fallback keeps a response cached from before a deploy working.
  const warrantyEndDate = unit.warrantyEnd ? new Date(unit.warrantyEnd) : null;
  const warrantyActive =
    unit.warrantyActive ??
    (warrantyEndDate !== null &&
      !Number.isNaN(warrantyEndDate.getTime()) &&
      warrantyEndDate >= new Date());
  const daysLeft =
    typeof unit.warrantyDaysLeft === 'number'
      ? unit.warrantyDaysLeft
      : warrantyEndDate && !Number.isNaN(warrantyEndDate.getTime())
        ? Math.ceil((warrantyEndDate.getTime() - Date.now()) / 86_400_000)
        : null;
  // The one line a buyer scans for: how much cover is actually left.
  const headline = warrantyHeadline(daysLeft);
  // Progress of the warranty period, for the timeline dot.
  let progress = 0;
  if (unit.warrantyStart && unit.warrantyEnd) {
    const start = new Date(unit.warrantyStart).getTime();
    const end = new Date(unit.warrantyEnd).getTime();
    const ratio = ((Date.now() - start) / (end - start)) * 100;
    progress = Number.isFinite(ratio) ? Math.min(100, Math.max(0, ratio)) : 0;
  }

  // With no photo and no grading, the card has nothing to look at before
  // the warranty block — the serial is then the strongest proof, so it
  // leads instead of sitting near the bottom.
  const leadWithSerials = photos.length === 0 && health === null && !grade;
  const serialsBlock =
    serials.length > 0 ? (
      <div>
        <p className="font-grotesk text-[11px] uppercase tracking-[0.14em] text-slate-400">
          Serial / identification
        </p>
        <div className="mt-1.5 flex flex-col divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50 px-3.5">
          {serials.map((s, i) => (
            <div key={i} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-[12px] text-slate-500">{s.label || 'Serial'}</span>
              <span className="font-mono text-[12px] font-semibold tracking-wide text-slate-800">
                {s.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  return (
    <main className="min-h-screen bg-slate-900 px-4 py-7">
      <div className="mx-auto flex max-w-md flex-col gap-3.5">
        <div className="overflow-hidden rounded-[20px] bg-white shadow-2xl">
          {/* Verified band */}
          <div className="flex items-center justify-between gap-3 bg-slate-800 px-5 py-4 text-white">
            <div>
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-green-400">
                <ShieldCheckIcon size={15} stroke="#4ade80" strokeWidth={2.4} />
                Verified Unit
              </p>
              <p className="font-grotesk text-[11px] uppercase tracking-[0.14em] text-slate-400">
                {shop.name.en} · {shop.name.bn}
              </p>
            </div>
            <span className="font-grotesk rounded-md border border-slate-600 bg-white/5 px-2 py-1 text-[11px] text-slate-400">
              #{publicSlug}
            </span>
          </div>

          <div className="flex flex-col gap-5 p-5">
            {/* Product identity */}
            <div className="text-center">
              <h1 className="font-grotesk text-xl font-bold leading-6">{product.name}</h1>
              <p className="mt-0.5 text-[13px] text-slate-500">
                {product.category} · {product.condition === 'pre-owned' ? 'Pre-owned' : 'New'}
                {grade ? ` · Grade ${grade}` : ''}
              </p>
            </div>

            {leadWithSerials && serialsBlock}

            {/* Photos of this exact unit */}
            {photos.length > 0 && (
              <div className={`grid gap-2 ${photos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {photos.map((src) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={src}
                    src={src}
                    alt={product.name}
                    className={`w-full rounded-xl border border-slate-100 object-cover ${
                      photos.length === 1 ? 'max-h-56' : 'aspect-square'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* Health ring — only for a unit that was actually graded */}
            {(health !== null || grade) && (
              <div className="flex items-center justify-center gap-6">
                {health !== null && (
                  <div className="relative h-32 w-32 flex-none">
                    <svg width="128" height="128" viewBox="0 0 128 128">
                      <circle cx="64" cy="64" r={RING_RADIUS} fill="none" stroke="#f1f5f9" strokeWidth="11" />
                      <circle
                        cx="64"
                        cy="64"
                        r={RING_RADIUS}
                        fill="none"
                        stroke={healthColor}
                        strokeWidth="11"
                        strokeLinecap="round"
                        strokeDasharray={`${ringDash} ${RING_CIRCUMFERENCE}`}
                        transform="rotate(-90 64 64)"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-baloo text-3xl font-bold leading-8">
                        {toBengaliDigits(health)}%
                      </span>
                      <span className="font-grotesk text-[10px] uppercase tracking-[0.16em] text-slate-400">
                        Health
                      </span>
                    </div>
                  </div>
                )}
                {grade && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-grotesk flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-[17px] font-bold text-amber-700">
                        {grade}
                      </span>
                      <span className="flex flex-col">
                        <span className="text-[13px] font-semibold">Grade {grade}</span>
                        <span className="text-[11px] text-slate-500">
                          {GRADE_MEANINGS[grade] ?? ''}
                        </span>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Provenance — a scanned unit that names its sale date is much
                harder to pass off as someone else's paperwork. */}
            {unit.soldAt && (
              <p className="text-[12px] text-slate-500">
                বিক্রয়ের তারিখ:{' '}
                <span className="font-semibold text-slate-700">{formatDate(unit.soldAt)}</span>
              </p>
            )}

            {/* Test notes */}
            {unit.testNotes && (
              <div>
                <p className="font-grotesk text-[11px] uppercase tracking-[0.14em] text-slate-400">
                  Test notes
                </p>
                <p className="mt-1.5 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-3 text-[13px] leading-[21px] text-slate-700">
                  {unit.testNotes}
                </p>
              </div>
            )}

            {!leadWithSerials && serialsBlock}

            {/* Warranty timeline */}
            {showWarranty && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <p className="font-grotesk text-[11px] uppercase tracking-[0.14em] text-slate-400">
                    Warranty
                  </p>
                  {unit.warrantyEnd && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        warrantyActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
                      }`}
                    >
                      {warrantyActive ? 'চলমান' : 'শেষ'}
                    </span>
                  )}
                </div>
                {unit.warrantyEnd ? (
                  <>
                    {headline && (
                      <p
                        className={`font-grotesk text-[15px] font-bold ${
                          warrantyActive ? 'text-slate-800' : 'text-red-600'
                        }`}
                      >
                        {headline}
                      </p>
                    )}
                    <div className="relative h-2 rounded-full bg-slate-100">
                      <div
                        className="absolute left-0 top-0 h-2 rounded-full bg-blue-600"
                        style={{ width: `${progress}%` }}
                      />
                      <div
                        className="absolute -top-[3px] h-3.5 w-3.5 rounded-full border-[3px] border-blue-600 bg-white shadow"
                        style={{ left: `calc(${progress}% - 7px)` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="flex flex-col">
                        <span className="text-slate-400">শুরু</span>
                        <span className="font-semibold">{formatDate(unit.warrantyStart)}</span>
                      </span>
                      <span className="flex flex-col text-right">
                        <span className="text-slate-400">শেষ</span>
                        <span className="font-semibold">{formatDate(unit.warrantyEnd)}</span>
                      </span>
                    </div>
                  </>
                ) : warranty.value > 0 ? (
                  // The cover is known even when the start date is not. Saying
                  // only "no information" here reads as "no warranty" — the
                  // period plus what is missing is both honest and useful.
                  <p className="text-[13px] text-slate-500">
                    এই ইউনিটে{' '}
                    <span className="font-semibold text-slate-700">
                      {toBengaliDigits(warranty.value)} {warrantyUnitLabel(warranty.unit)}
                    </span>{' '}
                    warranty আছে। শুরুর তারিখ এখনো বসানো হয়নি — দোকানে যোগাযোগ করুন।
                  </p>
                ) : (
                  <p className="text-[13px] text-slate-500">এই ইউনিটে warranty নেই</p>
                )}
                {(product.warrantyNotes || warranty.value > 0) && (
                  <p className="text-[11px] text-slate-400">
                    {product.warrantyNotes ?? 'Warranty'}
                    {warranty.value > 0 &&
                      ` · ${toBengaliDigits(warranty.value)} ${warrantyUnitLabel(warranty.unit)}`}
                  </p>
                )}
              </div>
            )}

            {/* When warranty does NOT apply */}
            {exclusions.length > 0 && (
              <div>
                <p className="font-grotesk text-[11px] uppercase tracking-[0.14em] text-slate-400">
                  Warranty যেসব ক্ষেত্রে প্রযোজ্য নয়
                </p>
                <ul className="mt-1.5 flex flex-col gap-1.5 rounded-xl border border-red-100 bg-red-50/60 px-3.5 py-3">
                  {exclusions.map((rule, i) => (
                    <li key={i} className="flex gap-2 text-[12px] leading-[18px] text-slate-700">
                      <XIcon size={13} strokeWidth={2.6} stroke="#ef4444" className="mt-0.5 flex-none" />
                      {rule}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Shop footer */}
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2.5">
                <span className="font-baloo flex h-9.5 w-9.5 items-center justify-center rounded-xl bg-amber-500 text-[17px] font-bold text-slate-900">
                  {shop.name.bn.trim().charAt(0)}
                </span>
                <span className="flex flex-col">
                  <span className="font-baloo text-[15px] font-bold">{shop.name.bn}</span>
                  <Link href={`/s/${shop.slug}`} className="text-[11px] text-slate-500">
                    সব product দেখুন →
                  </Link>
                </span>
              </div>
              <a
                href={`tel:${shop.contactPhone}`}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-[13px] font-semibold text-white"
              >
                <PhoneIcon size={13} strokeWidth={2.2} />
                Call
              </a>
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] leading-[18px] text-slate-500">
          এই পেজটি বিক্রেতার দেওয়া তথ্য থেকে স্বয়ংক্রিয়ভাবে তৈরি
          <br />
          <span className="font-grotesk text-[10px] uppercase tracking-[0.1em] text-slate-600">
            Powered by F-commerce OS
          </span>
        </p>
      </div>
    </main>
  );
}
