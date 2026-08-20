import Link from 'next/link';
import {
  ChatIcon,
  PackageIcon,
  ShieldCheckIcon,
  PaletteIcon,
} from '@/components/icons';

const FEATURES = [
  {
    Icon: PaletteIcon,
    title: 'নিজের Storefront',
    body: 'Theme বাছুন, link শেয়ার করুন — ক্রেতা নিজেই order request পাঠাবে।',
  },
  {
    Icon: ShieldCheckIcon,
    title: 'QR Trust Layer',
    body: 'Used product-এর health, serial ও warranty — QR scan করলেই verify।',
  },
  {
    Icon: ChatIcon,
    title: 'AI Assistant',
    body: 'Inbox-এর প্রশ্নের উত্তর, post লেখা, screenshot থেকে order — সব automated।',
  },
  {
    Icon: PackageIcon,
    title: 'Orders + Courier',
    body: 'COD হিসাব, fraud check, এক click-এ Steadfast/Pathao booking।',
  },
];

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col bg-slate-950 text-white">
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-14">
        <div className="flex items-center gap-3">
          <span className="font-grotesk flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500 text-xl font-bold text-slate-900">
            F
          </span>
          <span className="font-grotesk text-lg font-bold tracking-tight">F-commerce OS</span>
        </div>

        <h1 className="font-grotesk mt-8 max-w-2xl text-4xl font-bold leading-tight sm:text-5xl">
          আপনার online দোকান —<br />
          <span className="text-amber-400">catalogue থেকে courier</span> পর্যন্ত
        </h1>
        <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">
          Facebook page আর inbox-এ ব্যবসা চালানো seller-দের জন্য: storefront, order,
          বিশ্বাসযোগ্য verification আর AI assistant — এক জায়গায়।
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-900 shadow-lg shadow-amber-500/25 hover:bg-amber-400"
          >
            দোকান খুলুন — free
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-slate-700 px-6 py-3 text-sm font-semibold text-slate-200 hover:bg-slate-900"
          >
            Log in
          </Link>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15">
                <f.Icon size={19} stroke="#fbbf24" />
              </span>
              <p className="font-grotesk mt-3 font-semibold">{f.title}</p>
              <p className="mt-1 text-sm leading-6 text-slate-400">{f.body}</p>
            </div>
          ))}
        </div>
      </div>

      <footer className="font-grotesk border-t border-slate-900 py-5 text-center text-[11px] uppercase tracking-[0.14em] text-slate-600">
        Built for Bangladeshi online sellers · Powered by F-commerce OS
      </footer>
    </main>
  );
}
