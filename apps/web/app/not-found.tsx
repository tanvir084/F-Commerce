import Link from 'next/link';
import { PackageIcon } from '@/components/icons';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-8 text-center">
      <PackageIcon size={44} stroke="#94a3b8" strokeWidth={1.5} />
      <h1 className="text-2xl font-bold">পেজটি পাওয়া যায়নি</h1>
      <p className="max-w-sm text-sm text-gray-600">
        লিংকটি ভুল হতে পারে, অথবা page-টি সরিয়ে ফেলা হয়েছে। Verification link
        হলে বিক্রেতার সাথে যোগাযোগ করুন।
      </p>
      <Link
        href="/"
        className="mt-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
      >
        হোমপেজে ফিরুন
      </Link>
    </main>
  );
}
