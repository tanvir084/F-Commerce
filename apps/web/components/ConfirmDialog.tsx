'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';

interface ConfirmRequest {
  message: string;
  /** Red button for destructive actions; blue for ordinary confirmations. */
  danger?: boolean;
  confirmLabel?: string;
  resolve: (ok: boolean) => void;
}

/**
 * Styled, translatable replacement for window.confirm(). Native confirms are
 * unthemed, ignore the language switch, and some browsers let users suppress
 * them entirely — after which every "Delete?" silently answers itself.
 *
 * Usage:
 *   const { confirm, dialog } = useConfirm();
 *   ...
 *   if (!(await confirm(t('Delete this product?'), { danger: true }))) return;
 *   ...
 *   return <>...{dialog}</>;
 */
export function useConfirm() {
  const { t } = useT();
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  // The open dialog's resolver — kept in a ref so unmounting can answer "no"
  // instead of leaving the caller's await hanging forever.
  const pending = useRef<ConfirmRequest | null>(null);

  useEffect(() => {
    return () => pending.current?.resolve(false);
  }, []);

  const confirm = useCallback(
    (message: string, opts?: { danger?: boolean; confirmLabel?: string }) =>
      new Promise<boolean>((resolve) => {
        const req: ConfirmRequest = { message, ...opts, resolve };
        pending.current = req;
        setRequest(req);
      }),
    [],
  );

  const answer = useCallback((ok: boolean) => {
    pending.current?.resolve(ok);
    pending.current = null;
    setRequest(null);
  }, []);

  const dialog = request ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onClick={() => answer(false)}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-sm leading-6 text-slate-700">{request.message}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={() => answer(false)}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            {t('Cancel')}
          </button>
          <button
            onClick={() => answer(true)}
            autoFocus
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${
              request.danger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {request.confirmLabel ?? t('Confirm')}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { confirm, dialog };
}
