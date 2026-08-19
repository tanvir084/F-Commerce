import type { Metadata } from 'next';
import { Baloo_Da_2, Noto_Sans_Bengali, Space_Grotesk } from 'next/font/google';
import { I18nProvider } from '@/lib/i18n';
import './globals.css';

const balooDa = Baloo_Da_2({
  subsets: ['bengali', 'latin'],
  weight: ['500', '600', '700'],
  variable: '--font-baloo',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-grotesk',
});

const notoBengali = Noto_Sans_Bengali({
  subsets: ['bengali'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bengali',
});

export const metadata: Metadata = {
  title: 'F-commerce OS',
  description:
    'Catalogue, storefront and AI assistant for Facebook-commerce sellers',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${balooDa.variable} ${spaceGrotesk.variable} ${notoBengali.variable}`}
    >
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
