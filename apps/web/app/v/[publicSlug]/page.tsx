import type { Metadata } from 'next';
import Link from 'next/link';
import { getVerification } from '@/lib/public-api';
import { toBengaliDigits } from '@/lib/format';

interface Props {
  params: Promise<{ publicSlug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { publicSlug } = await params;
  const { product, shop } = await getVerification(publicSlug);
  return {
    title: `Verified unit — ${product.name}`,
    description: `${shop.name.bn} verified pre-owned unit: ${product.name}. Health, grade and warranty on record.`,
    robots: { index: false }, // verification links are semi-private
  };
}

const dateFmt = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'long' });

function formatDate(iso: string | null): string {
  return iso ? dateFmt.format(new Date(iso)) : '—';
}

export default async function VerificationPage({ params }: Props) {
  const { publicSlug } = await params;
  const { unit, product, shop } = await getVerification(publicSlug);

  const warrantyActive =
    unit.warrantyEnd !== null && new Date(unit.warrantyEnd) >= new Date();

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="mb-5 text-center">
          <span className="mb-2 inline-block rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
            ✓ Verified by {shop.name.en}
          </span>
          <h1 className="text-lg font-bold leading-snug">{product.name}</h1>
          <p className="text-sm text-gray-500">
            {product.category} · {product.condition === 'pre-owned' ? 'Pre-owned' : 'New'}
          </p>
        </div>

        {/* Health meter */}
        <div className="mb-5">
          <div className="mb-1 flex items-baseline justify-between text-sm">
            <span className="font-medium">Health</span>
            <span className="text-lg font-bold">{toBengaliDigits(unit.healthPercent)}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full ${
                unit.healthPercent >= 90
                  ? 'bg-green-500'
                  : unit.healthPercent >= 70
                    ? 'bg-amber-500'
                    : 'bg-red-500'
              }`}
              style={{ width: `${unit.healthPercent}%` }}
            />
          </div>
        </div>

        <dl className="space-y-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-gray-500">Grade</dt>
            <dd className="font-semibold">
              {unit.grade}
              <span className="ml-1 font-normal text-gray-500">
                {unit.grade === 'A' ? '(like new)' : unit.grade === 'B' ? '(light wear)' : '(visible wear)'}
              </span>
            </dd>
          </div>

          {unit.testNotes && (
            <div>
              <dt className="mb-1 text-gray-500">Test notes</dt>
              <dd className="rounded-md bg-gray-50 p-3 leading-relaxed">{unit.testNotes}</dd>
            </div>
          )}

          <div className="flex justify-between">
            <dt className="text-gray-500">Warranty শুরু</dt>
            <dd className="font-medium">{formatDate(unit.warrantyStart)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-gray-500">Warranty শেষ</dt>
            <dd className="font-medium">
              {formatDate(unit.warrantyEnd)}
              {unit.warrantyEnd && (
                <span
                  className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${
                    warrantyActive
                      ? 'bg-green-100 text-green-700'
                      : 'bg-red-100 text-red-600'
                  }`}
                >
                  {warrantyActive ? 'চলমান' : 'শেষ'}
                </span>
              )}
            </dd>
          </div>
          {product.warrantyNotes && (
            <p className="text-xs text-gray-500">{product.warrantyNotes}</p>
          )}
        </dl>

        <div className="mt-6 border-t border-gray-100 pt-4 text-center text-sm">
          <p className="font-semibold">{shop.name.bn}</p>
          <a href={`tel:${shop.contactPhone}`} className="text-blue-600">
            {shop.contactPhone}
          </a>
          <p className="mt-1">
            <Link href={`/s/${shop.slug}`} className="text-xs text-gray-400 hover:underline">
              সব product দেখুন →
            </Link>
          </p>
        </div>
      </div>

      <p className="mt-4 text-center text-xs text-gray-400">
        এই পেজটি বিক্রেতার দেওয়া তথ্য থেকে স্বয়ংক্রিয়ভাবে তৈরি · Powered by F-commerce OS
      </p>
    </main>
  );
}
