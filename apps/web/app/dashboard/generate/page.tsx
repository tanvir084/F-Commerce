'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { api, getToken } from '@/lib/api';
import type { Product } from '@/lib/types';
import { copyText } from '@/lib/format';
import { CheckIcon, CopyIcon, RefreshIcon } from '@/components/icons';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const MARKER = '===COMMENT===';

export default function GeneratePage() {
  const { t } = useT();
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState('');
  const [raw, setRaw] = useState('');
  const [post, setPost] = useState('');
  const [comment, setComment] = useState('');
  const [feedback, setFeedback] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'post' | 'comment' | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api<Product[]>('/products').then(setProducts).catch(() => {});
  }, []);

  async function generate(withFeedback: boolean) {
    if (!productId) return;
    setError(null);
    setRaw('');
    if (!withFeedback) {
      setPost('');
      setComment('');
    }
    setStreaming(true);
    const abort = new AbortController();
    abortRef.current = abort;

    let text = '';
    try {
      const res = await fetch(`${API_URL}/listings/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({
          productId,
          ...(withFeedback && feedback.trim()
            ? { feedback: feedback.trim(), previous: post }
            : {}),
        }),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message ?? `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const event of events) {
          const line = event.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          let payload: {
            delta?: string;
            error?: string;
          };
          try {
            payload = JSON.parse(line.slice(6));
          } catch {
            continue; // a truncated chunk must not kill the whole post
          }
          if (payload.delta) {
            text += payload.delta;
            setRaw(text);
          }
          if (payload.error) setError(payload.error);
        }
      }

      // Split into editable post + comment once complete.
      const idx = text.indexOf(MARKER);
      setPost((idx === -1 ? text : text.slice(0, idx)).trim());
      setComment(idx === -1 ? '' : text.slice(idx + MARKER.length).trim());
      setRaw('');
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  async function copy(kind: 'post' | 'comment') {
    await copyText(kind === 'post' ? post : comment);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1500);
  }

  const selected = products.find((p) => p.id === productId);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-bold">{t('Listing generator')}</h1>
      <p className="mb-6 text-sm text-gray-600">
        Product in → publish-ready Bengali Facebook post + English specs
        first-comment out. Copy rules live in{' '}
        <Link href="/dashboard/style" className="text-blue-600 hover:underline">
          Post style
        </Link>
        .
      </p>

      {products.length === 0 && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          No products yet —{' '}
          <Link href="/dashboard/products/new" className="font-medium underline">
            add one first
          </Link>
          , then generate its post here.
        </p>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <select
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          className="min-w-64 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">{t('Pick a product…')}</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.condition})
            </option>
          ))}
        </select>
        <button
          onClick={() => (streaming ? abortRef.current?.abort() : generate(false))}
          disabled={!streaming && !productId}
          className={`rounded-md px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
            streaming ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
          }`}
        >
          {streaming ? t('■ Stop') : selected ? t('Generate post') : t('Generate')}
        </button>
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{t(error)}</p>
      )}

      {raw && (
        <div className="mb-4 rounded-xl border border-gray-200 bg-white p-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
            Generating…
          </p>
          <p className="whitespace-pre-wrap leading-relaxed">
            {raw.replace(MARKER, '\n——— first comment ———\n')}
            <span className="animate-pulse">▍</span>
          </p>
        </div>
      )}

      {post && !raw && (
        <>
          <div className="mb-4 rounded-xl border border-gray-200 bg-white p-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                Post — edit inline
              </span>
              <button
                onClick={() => copy('post')}
                className="rounded-md bg-gray-100 px-3 py-1 text-sm font-medium hover:bg-gray-200"
              >
                {copied === 'post' ? (
                  <span className="flex items-center gap-1.5">
                    <CheckIcon size={13} strokeWidth={3} /> {t('Copied')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <CopyIcon size={13} /> {t('Copy post')}
                  </span>
                )}
              </button>
            </div>
            <textarea
              value={post}
              onChange={(e) => setPost(e.target.value)}
              rows={Math.min(24, post.split('\n').length + 2)}
              className="w-full resize-y rounded-md border border-gray-200 p-3 text-sm leading-relaxed focus:border-blue-500 focus:outline-none"
            />
          </div>

          {comment && (
            <div className="mb-4 rounded-xl border border-gray-200 bg-white p-5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                  First comment (Key Specifications)
                </span>
                <button
                  onClick={() => copy('comment')}
                  className="rounded-md bg-gray-100 px-3 py-1 text-sm font-medium hover:bg-gray-200"
                >
                  {copied === 'comment' ? (
                    <span className="flex items-center gap-1.5">
                      <CheckIcon size={13} strokeWidth={3} /> {t('Copied')}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <CopyIcon size={13} /> {t('Copy comment')}
                    </span>
                  )}
                </button>
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={Math.min(14, comment.split('\n').length + 2)}
                className="w-full resize-y rounded-md border border-gray-200 p-3 font-mono text-sm leading-relaxed focus:border-blue-500 focus:outline-none"
              />
            </div>
          )}

          <div className="flex gap-2">
            <input
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder='Feedback, e.g. "shorter hook" / "no emoji"'
              className="flex-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
            <button
              onClick={() => generate(true)}
              disabled={streaming || !feedback.trim()}
              className="rounded-md border border-blue-600 px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-50"
            >
              <RefreshIcon size={13} className="inline" /> {t('Regenerate')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
