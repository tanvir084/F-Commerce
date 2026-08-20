'use client';

import { useEffect, useState } from 'react';
import { copyText } from '@/lib/format';
import QRCode from 'qrcode';

/**
 * QR for a used unit's public verification URL. The seller prints this and
 * attaches it to the physical unit.
 */
export function QrModal({
  publicSlug,
  productName,
  onClose,
}: {
  publicSlug: string;
  productName: string;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/v/${publicSlug}`
      : '';

  useEffect(() => {
    if (!verifyUrl) return;
    QRCode.toDataURL(verifyUrl, { width: 480, margin: 2 }).then(setDataUrl)
      .catch(() => setFailed(true));
  }, [verifyUrl]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs rounded-xl bg-white p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1 font-semibold">Verification QR</h3>
        <p className="mb-3 truncate text-xs text-gray-500">{productName}</p>

        {dataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={dataUrl} alt="Verification QR code" className="mx-auto w-56" />
        ) : failed ? (
          <div className="mx-auto flex h-56 w-56 items-center justify-center px-4 text-center text-sm text-red-600">
            Could not generate the QR code — the link below still works.
          </div>
        ) : (
          <div className="mx-auto flex h-56 w-56 items-center justify-center text-sm text-gray-400">
            Generating…
          </div>
        )}

        <p className="mt-2 break-all font-mono text-xs text-gray-500">{verifyUrl}</p>

        <div className="mt-4 flex flex-col gap-2">
          {dataUrl && (
            <a
              href={dataUrl}
              download={`verify-${publicSlug}.png`}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Download PNG
            </a>
          )}
          <button
            onClick={async () => {
              await copyText(verifyUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
          >
            {copied ? 'Copied ✓' : 'Copy link'}
          </button>
          <a
            href={verifyUrl}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-blue-600 hover:underline"
          >
            Open page ↗
          </a>
        </div>
      </div>
    </div>
  );
}
