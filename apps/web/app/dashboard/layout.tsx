'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, getToken, clearToken } from '@/lib/api';
import { useT } from '@/lib/i18n';
import {
  BagIcon,
  ChartIcon,
  ChatIcon,
  TrendIcon,
  FileTextIcon,
  LogoutIcon,
  PackageIcon,
  PaletteIcon,
  PercentIcon,
  PenIcon,
  BrushIcon,
  SettingsIcon,
} from '@/components/icons';

const links = [
  { href: '/dashboard/products', label: 'Products', Icon: PackageIcon },
  { href: '/dashboard/orders', label: 'Orders', Icon: BagIcon },
  { href: '/dashboard/reports', label: 'Sales report', Icon: TrendIcon },
  { href: '/dashboard/discounts', label: 'Discounts', Icon: PercentIcon },
  { href: '/dashboard/policies', label: 'Policies', Icon: FileTextIcon },
  { href: '/dashboard/assistant', label: 'Inbox assistant', Icon: ChatIcon },
  { href: '/dashboard/generate', label: 'Listing generator', Icon: PenIcon },
  { href: '/dashboard/style', label: 'Post style', Icon: BrushIcon },
  { href: '/dashboard/design', label: 'Storefront design', Icon: PaletteIcon },
  { href: '/dashboard/evals', label: 'Evals', Icon: ChartIcon },
  { href: '/dashboard/settings', label: 'Shop settings', Icon: SettingsIcon },
];

interface ShopChip {
  name: { bn: string; en: string };
  slug: string;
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

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
    } else {
      setReady(true);
      api<ShopChip>('/shops/me').then(setShop).catch(() => {});
    }
  }, [router]);

  // New storefront order requests: badge on the Orders link. Re-checked on
  // navigation and every minute so the count stays honest while working.
  useEffect(() => {
    if (!getToken()) return;
    const check = () =>
      api<unknown[]>('/orders?status=requested')
        .then((list) => setRequestCount(list.length))
        .catch(() => {});
    check();
    const timer = setInterval(check, 60_000);
    return () => clearInterval(timer);
  }, [pathname]);

  if (!ready) return null;

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-[232px] flex-none flex-col bg-slate-900 text-slate-300">
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-4.5 py-5">
          <span className="font-grotesk flex h-8.5 w-8.5 items-center justify-center rounded-[10px] bg-amber-500 text-base font-bold text-slate-900">
            F
          </span>
          <span className="flex flex-col">
            <span className="font-grotesk text-[15px] font-bold leading-[18px] text-white">
              F-commerce OS
            </span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-slate-500">
              {t('Seller dashboard')}
            </span>
          </span>
        </div>

        <div className="mx-3 mt-3 flex overflow-hidden rounded-lg border border-slate-700 text-xs font-semibold">
          <button
            onClick={() => setLang('en')}
            className={`flex-1 py-1.5 ${lang === 'en' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
          >
            English
          </button>
          <button
            onClick={() => setLang('bn')}
            className={`flex-1 py-1.5 ${lang === 'bn' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
          >
            বাংলা
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 p-3 text-sm font-medium">
          {links.map(({ href, label, Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 ${
                  active ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon size={16} stroke={active ? '#ffffff' : '#94a3b8'} />
                {t(label)}
                {href === '/dashboard/orders' && requestCount > 0 && (
                  <span className="ml-auto rounded-full bg-violet-500 px-2 py-0.5 text-[11px] font-bold text-white">
                    {requestCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {shop && (
          <a
            href={`/s/${shop.slug}`}
            target="_blank"
            rel="noreferrer"
            className="mx-3 flex items-center gap-2.5 rounded-xl bg-slate-800 px-3 py-2.5 hover:bg-slate-700"
            title="Open storefront"
          >
            <span className="font-baloo flex h-8 w-8 flex-none items-center justify-center rounded-[9px] bg-amber-500 text-[15px] font-bold text-slate-900">
              {shop.name.bn.trim().charAt(0)}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] font-semibold leading-4 text-white">
                {shop.name.bn}
              </span>
              <span className="font-grotesk truncate text-[10px] text-slate-500">
                /s/{shop.slug} ↗
              </span>
            </span>
          </a>
        )}

        <button
          onClick={() => {
            clearToken();
            router.replace('/login');
          }}
          className="m-3 flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-400 hover:bg-slate-800"
        >
          <LogoutIcon size={16} stroke="#94a3b8" />
          {t('Log out')}
        </button>
      </aside>
      <main className="flex-1 bg-slate-50 p-6">{children}</main>
    </div>
  );
}
