'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, getToken, clearToken } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useShopEvents } from '@/lib/use-shop-events';
import { ShopFeaturesProvider } from '@/lib/shop-features';
import { ShopFeatures } from '@/lib/public-api';
import {
  BagIcon,
  ChartIcon,
  ChatIcon,
  TrendIcon,
  TruckIcon,
  ExternalLinkIcon,
  FileTextIcon,
  GiftIcon,
  LogoutIcon,
  MenuIcon,
  PackageIcon,
  PaletteIcon,
  PercentIcon,
  PhoneIcon,
  QrIcon,
  PenIcon,
  BrushIcon,
  SettingsIcon,
  ShieldCheckIcon,
  XIcon,
} from '@/components/icons';

/** Grouped navigation — 11 flat links were hard to scan. */
const GROUPS: Array<{
  title: string;
  links: Array<{ href: string; label: string; Icon: typeof PackageIcon }>;
}> = [
  {
    title: 'Catalogue',
    links: [
      { href: '/dashboard/products', label: 'Products', Icon: PackageIcon },
      { href: '/dashboard/policies', label: 'Policies', Icon: FileTextIcon },
    ],
  },
  {
    title: 'Selling',
    links: [
      { href: '/dashboard/orders', label: 'Orders', Icon: BagIcon },
      { href: '/dashboard/follow-ups', label: 'Follow-ups', Icon: PhoneIcon },
      { href: '/dashboard/discounts', label: 'Discounts', Icon: PercentIcon },
      { href: '/dashboard/coupons', label: 'Coupons', Icon: GiftIcon },
      { href: '/dashboard/cod', label: 'COD to collect', Icon: TruckIcon },
      { href: '/dashboard/expenses', label: 'Expenses', Icon: ChartIcon },
      { href: '/dashboard/reports', label: 'Sales report', Icon: TrendIcon },
      { href: '/dashboard/reviews', label: 'Reviews', Icon: ShieldCheckIcon },
    ],
  },
  {
    title: 'Storefront',
    links: [
      { href: '/dashboard/design', label: 'Storefront design', Icon: PaletteIcon },
      { href: '/dashboard/poster', label: 'Shop QR poster', Icon: QrIcon },
    ],
  },
  {
    title: 'AI tools',
    links: [
      { href: '/dashboard/assistant', label: 'Inbox assistant', Icon: ChatIcon },
      { href: '/dashboard/generate', label: 'Listing generator', Icon: PenIcon },
      { href: '/dashboard/style', label: 'Post style', Icon: BrushIcon },
      { href: '/dashboard/evals', label: 'Evals', Icon: ChartIcon },
    ],
  },
  {
    title: 'Shop',
    links: [
      { href: '/dashboard/settings', label: 'Shop settings', Icon: SettingsIcon },
      { href: '/dashboard/billing', label: 'Subscription', Icon: PercentIcon },
    ],
  },
];

/** Only rendered for the platform operator. */
const ADMIN_GROUP = {
  title: 'Platform',
  links: [{ href: '/dashboard/admin', label: 'Platform admin', Icon: ChartIcon }],
};

interface ShopChip {
  name: { bn: string; en: string };
  slug: string;
  features?: ShopFeatures;
  pickupDiscountPoisha?: number;
}

interface PlanChip {
  plan: string;
  status: 'trial' | 'active' | 'expired';
  daysLeft: number | null;
  readOnly: boolean;
}

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, lang, setLang } = useT();
  const [ready, setReady] = useState(false);
  const [shop, setShop] = useState<ShopChip | null>(null);
  const [requestCount, setRequestCount] = useState(0);
  const [followUpCount, setFollowUpCount] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [role, setRole] = useState<string>('owner');
  const [plan, setPlan] = useState<PlanChip | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
    } else {
      setReady(true);
      api<ShopChip>('/shops/me').then(setShop).catch(() => {});
      api<{ role?: string }>('/auth/me')
        .then((me) => setRole(me.role ?? 'owner'))
        .catch(() => {});
      api<PlanChip>('/billing/plan').then(setPlan).catch(() => {});
    }
  }, [router]);

  // New storefront order requests: badge on the Orders link. Refreshed on
  // navigation, on every live event, and on a slow safety-net interval in
  // case the stream is blocked by a proxy.
  const refreshRequestCount = useCallback(() => {
    if (!getToken()) return;
    api<unknown[]>('/orders?status=requested')
      .then((list) => setRequestCount(list.length))
      .catch(() => {});

    // Buyers waiting on a call: abandoned checkouts plus anyone whose
    // sold-out product is back. Both are only useful if the seller sees them.
    Promise.all([
      api<unknown[]>('/abandoned').catch(() => []),
      api<Array<{ ready: boolean }>>('/stock-alerts').catch(() => []),
    ])
      .then(([abandoned, alerts]) =>
        setFollowUpCount(abandoned.length + alerts.filter((a) => a.ready).length),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshRequestCount();
    const timer = setInterval(refreshRequestCount, 5 * 60_000);
    return () => clearInterval(timer);
  }, [pathname, refreshRequestCount]);

  useShopEvents((type) => {
    if (type.startsWith('order')) refreshRequestCount();
  }, ready);

  // Any navigation closes the mobile drawer.
  useEffect(() => setDrawerOpen(false), [pathname]);

  if (!ready) return null;

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-300">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-5">
        <span className="font-grotesk flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-amber-500 text-base font-bold text-slate-900">
          F
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-grotesk text-[15px] font-bold leading-5 text-white">
            F-commerce OS
          </span>
          <span className="font-grotesk text-[10px] uppercase tracking-[0.14em] text-slate-500">
            {t('Seller dashboard')}
          </span>
        </span>
        <button
          onClick={() => setDrawerOpen(false)}
          className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden"
          aria-label="Close menu"
        >
          <XIcon size={18} />
        </button>
      </div>

      {/* Language */}
      <div className="mx-4 mt-4 flex overflow-hidden rounded-lg border border-slate-700 text-xs font-semibold">
        {(['en', 'bn'] as const).map((code) => (
          <button
            key={code}
            onClick={() => setLang(code)}
            className={`flex-1 py-1.5 transition-colors ${
              lang === code ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {code === 'en' ? 'English' : 'বাংলা'}
          </button>
        ))}
      </div>

      {/* Grouped links */}
      <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-5 text-sm">
        {[...GROUPS, ...(role === 'superadmin' ? [ADMIN_GROUP] : [])].map((group) => (
          <div key={group.title} className="flex flex-col gap-1">
            <p className="font-grotesk px-3 pb-1 text-[10px] uppercase tracking-[0.16em] text-slate-600">
              {t(group.title)}
            </p>
            {group.links.map(({ href, label, Icon }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 font-medium transition-colors ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon size={16} stroke={active ? '#ffffff' : '#94a3b8'} />
                  <span className="truncate">{t(label)}</span>
                  {href === '/dashboard/orders' && requestCount > 0 && (
                    <span className="ml-auto rounded-full bg-violet-500 px-2 py-0.5 text-[11px] font-bold text-white">
                      {requestCount}
                    </span>
                  )}
                  {href === '/dashboard/follow-ups' && followUpCount > 0 && (
                    <span className="ml-auto rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                      {followUpCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Shop + logout */}
      <div className="border-t border-slate-800 p-4">
        {shop && (
          <a
            href={`/s/${shop.slug}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-3 rounded-xl bg-slate-800 px-3 py-2.5 transition-colors hover:bg-slate-700"
            title={t('Open storefront')}
          >
            <span className="font-baloo flex h-8 w-8 flex-none items-center justify-center rounded-[9px] bg-amber-500 text-[15px] font-bold text-slate-900">
              {shop.name.bn.trim().charAt(0)}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] font-semibold leading-4 text-white">
                {shop.name.bn}
              </span>
              <span className="font-grotesk truncate text-[10px] text-slate-500">
                /s/{shop.slug}
              </span>
            </span>
            <ExternalLinkIcon size={13} stroke="#64748b" className="ml-auto flex-none" />
          </a>
        )}
        <button
          onClick={() => {
            clearToken();
            router.replace('/login');
          }}
          className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
        >
          <LogoutIcon size={16} stroke="#94a3b8" />
          {t('Log out')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="hidden w-[248px] flex-none lg:block">
        <div className="fixed inset-y-0 w-[248px]">{sidebar}</div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/60"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[268px] shadow-2xl">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button
            onClick={() => setDrawerOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label="Open menu"
          >
            <MenuIcon size={20} />
          </button>
          <span className="font-grotesk text-sm font-bold">F-commerce OS</span>
          {requestCount > 0 && (
            <Link
              href="/dashboard/orders"
              className="ml-auto rounded-full bg-violet-500 px-2.5 py-0.5 text-[11px] font-bold text-white"
            >
              {requestCount} {t('new')}
            </Link>
          )}
        </header>

        {/* Subscription state is worth interrupting for — an expired shop
            silently failing to save would be far more confusing. */}
        {plan && (plan.readOnly || (plan.status === 'trial' && (plan.daysLeft ?? 99) <= 5)) && (
          <div
            className={`flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm font-medium sm:px-6 lg:px-8 ${
              plan.readOnly ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900'
            }`}
          >
            <span>
              {plan.readOnly
                ? t('Your subscription has expired — the shop is read-only until you renew.')
                : `${t('Trial ends in')} ${plan.daysLeft} ${t('days')}`}
            </span>
            <Link
              href="/dashboard/billing"
              className={`ml-auto rounded-lg px-3 py-1 text-xs font-bold ${
                plan.readOnly ? 'bg-white text-red-700' : 'bg-amber-600 text-white'
              }`}
            >
              {t('Renew now')}
            </Link>
          </div>
        )}

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {/* Pages read the shop's feature switches from here. */}
          <ShopFeaturesProvider
            features={shop?.features ?? null}
            pickupDiscountPoisha={shop?.pickupDiscountPoisha}
          >
            {children}
          </ShopFeaturesProvider>
        </main>
      </div>
    </div>
  );
}
