'use client';

import { messengerLink, productEnquiry, whatsappLink } from '@/lib/chat-links';
import { ChatIcon } from '@/components/icons';

/**
 * WhatsApp / Messenger buttons with the product and price already written
 * into the message. Renders nothing when the shop has set no handles.
 */
export function ChatButtons({
  whatsapp,
  messenger,
  productName,
  price,
  url,
  label,
}: {
  whatsapp?: string | null;
  messenger?: string | null;
  /** Omitted on the shop page — then the message is a plain greeting. */
  productName?: string;
  price?: string;
  url: string;
  label: string;
}) {
  const message = productName
    ? productEnquiry(productName, price ?? '', url)
    : `${url}\n\nআসসালামু আলাইকুম, একটা জিনিস জানতে চাই।`;

  const wa = whatsapp ? whatsappLink(whatsapp, message) : null;
  const me = messenger ? messengerLink(messenger) : null;
  if (!wa && !me) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {wa && (
        <a
          href={wa}
          target="_blank"
          rel="noreferrer"
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-[13px] font-bold text-white"
        >
          <ChatIcon size={15} stroke="#ffffff" strokeWidth={2.2} />
          WhatsApp
        </a>
      )}
      {me && (
        <a
          href={me}
          target="_blank"
          rel="noreferrer"
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-[13px] font-bold text-white"
        >
          <ChatIcon size={15} stroke="#ffffff" strokeWidth={2.2} />
          Messenger
        </a>
      )}
      <span className="sr-only">{label}</span>
    </div>
  );
}
