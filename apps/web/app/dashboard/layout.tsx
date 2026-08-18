'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { getToken, clearToken } from '@/lib/api';

const links = [
  { href: '/dashboard/products', label: 'Products' },
  { href: '/dashboard/policies', label: 'Policies' },
  { href: '/dashboard/assistant', label: 'Inbox assistant' },
  { href: '/dashboard/generate', label: 'Listing generator' },
  { href: '/dashboard/style', label: 'Post style' },
  { href: '/dashboard/evals', label: 'Evals' },
  { href: '/dashboard/settings', label: 'Shop settings' },
];

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
    } else {
      setReady(true);
    }
  }, [router]);

  if (!ready) return null;

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-56 flex-col border-r border-gray-200 bg-white">
        <div className="border-b border-gray-200 p-4">
          <span className="text-lg font-bold">F-commerce OS</span>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`block rounded-md px-3 py-2 text-sm font-medium ${
                pathname.startsWith(link.href)
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <button
          onClick={() => {
            clearToken();
            router.replace('/login');
          }}
          className="m-3 rounded-md px-3 py-2 text-left text-sm font-medium text-gray-500 hover:bg-gray-100"
        >
          Log out
        </button>
      </aside>
      <main className="flex-1 bg-gray-50 p-6">{children}</main>
    </div>
  );
}
