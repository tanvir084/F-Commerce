'use client';

import { useEffect, useState } from 'react';
import { copyText } from '@/lib/format';
import { storefrontStrings } from '@/lib/storefront-i18n';
import type { ThemeLang } from '@/lib/theme';
import { CheckIcon, CopyIcon } from '@/components/icons';

/**
 * Sharing is how a Facebook-commerce product actually travels: a buyer
 * forwards it to a friend, the seller drops it in a group. The message is
 * pre-written so nobody has to compose one.
 */
export function ShareButtons({
  lang,
  text,
  path,
}: {
  lang: ThemeLang;
  /** Already-formatted "name — ৳price". */
  text: string;
  /** Site-relative path; the absolute URL is resolved in the browser. */
  path: string;
}) {
  const S = storefrontStrings(lang);
  const [copied, setCopied] = useState(false);
  // The absolute URL only exists in the browser. Reading window during render
  // makes the server and client markup disagree (a hydration error), so the
  // origin is filled in after mount instead.
  const [origin, setOrigin] = useState('');

  useEffect(() => setOrigin(window.location.origin), []);

  const url = `${origin}${path}`;
  const message = `${text}\n${url}`;

  const targets = [
    {
      key: 'whatsapp',
      label: 'WhatsApp',
      color: '#25d366',
      href: `https://wa.me/?text=${encodeURIComponent(message)}`,
    },
    {
      key: 'messenger',
      label: 'Messenger',
      color: '#0084ff',
      // The share dialog works on desktop and in the mobile browser alike.
      href: `https://www.facebook.com/dialog/send?link=${encodeURIComponent(
        url,
      )}&app_id=0&redirect_uri=${encodeURIComponent(url)}`,
    },
    {
      key: 'facebook',
      label: 'Facebook',
      color: '#1877f2',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-[13px] font-semibold text-slate-600">{S.shareTitle}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {targets.map((target) => (
          <a
            key={target.key}
            href={target.href}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl px-4 py-2 text-[13px] font-bold text-white"
            style={{ background: target.color }}
          >
            {target.label}
          </a>
        ))}
        <button
          type="button"
          onClick={async () => {
            if (await copyText(url)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }
          }}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-[13px] font-semibold text-slate-700"
        >
          {copied ? (
            <>
              <CheckIcon size={13} strokeWidth={3} stroke="#16a34a" />
              {S.linkCopied}
            </>
          ) : (
            <>
              <CopyIcon size={13} />
              {S.copyLink}
            </>
          )}
        </button>
      </div>
    </section>
  );
}
