'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { CheckIcon } from '@/components/icons';

interface ShopMe {
  slug: string;
  contactPhone: string;
  pickupPoint: string | null;
  courierFees: { insideDhakaPoisha: number; outsideDhakaPoisha: number };
}

const DISMISS_KEY = 'fc_onboarding_dismissed';

/**
 * Signup → first product → live storefront in under 10 minutes (Week 8).
 * Shows until every step is done (or the seller dismisses it).
 */
export function OnboardingChecklist({ productCount }: { productCount: number }) {
  const [shop, setShop] = useState<ShopMe | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    setDismissed(localStorage.getItem(DISMISS_KEY) === '1');
    api<ShopMe>('/shops/me').then(setShop).catch(() => {});
  }, []);

  if (dismissed || !shop) return null;

  const steps = [
    {
      done: productCount > 0,
      label: 'প্রথম product যোগ করুন',
      href: '/dashboard/products/new',
      cta: 'Add product',
    },
    {
      done:
        shop.courierFees.insideDhakaPoisha > 0 ||
        shop.courierFees.outsideDhakaPoisha > 0 ||
        !!shop.pickupPoint,
      label: 'Delivery charge ও pickup point দিন',
      href: '/dashboard/settings',
      cta: 'Shop settings',
    },
    {
      done: false, // always show the link — it IS the reward
      label: 'আপনার storefront দেখুন ও share করুন',
      href: `/s/${shop.slug}`,
      cta: 'Open storefront ↗',
      external: true,
    },
  ];

  const allDone = productCount > 0 && steps[1].done;

  return (
    <div className="mb-8 rounded-2xl border border-blue-200 bg-blue-50 p-6">
      <div className="mb-5 flex items-start justify-between">
        <div>
          <h2 className="text-base font-bold">
            {allDone ? 'আপনার দোকান live!' : 'শুরু করুন — ৩টি ধাপ'}
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {allDone
              ? 'Storefront link-টি Facebook page-এ pin করে দিন।'
              : 'কয়েক মিনিটেই আপনার দোকান online হয়ে যাবে।'}
          </p>
        </div>
        <button
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, '1');
            setDismissed(true);
          }}
          className="text-sm text-gray-400 hover:text-gray-600"
          aria-label="Dismiss"
        >
          ✕
        </button>
      </div>
      <ol className="space-y-3">
        {steps.map((step, i) => (
          <li key={i} className="flex items-center justify-between gap-3 text-sm">
            <span className={step.done ? 'text-gray-400 line-through' : ''}>
              <span className="mr-1.5 inline-flex align-[-2px]">
                {step.done ? (
                  <CheckIcon size={14} strokeWidth={3} stroke="#16a34a" />
                ) : (
                  <span className="text-slate-400">{i + 1}.</span>
                )}
              </span>
              {step.label}
            </span>
            {step.external ? (
              <a
                href={step.href}
                target="_blank"
                rel="noreferrer"
                className="flex-none font-medium text-blue-600 hover:underline"
              >
                {step.cta}
              </a>
            ) : (
              !step.done && (
                <Link
                  href={step.href}
                  className="flex-none font-medium text-blue-600 hover:underline"
                >
                  {step.cta}
                </Link>
              )
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
