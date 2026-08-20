'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { getToken } from '@/lib/api';
import { copyText, formatTaka } from '@/lib/format';
import { CheckIcon, CopyIcon, StopIcon } from '@/components/icons';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

interface Source {
  productId: string;
  name: string | null;
  category: string | null;
  condition: 'new' | 'pre-owned' | null;
  pricePoisha: number | null;
}

export default function AssistantPage() {
  const { t } = useT();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [sources, setSources] = useState<Source[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (streaming) {
      abortRef.current?.abort();
      return;
    }

    setAnswer('');
    setSources([]);
    setError(null);
    setStreaming(true);
    const abort = new AbortController();
    abortRef.current = abort;

    try {
      const res = await fetch(`${API_URL}/assistant/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({ question }),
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
            done?: boolean;
            sources?: Source[];
            error?: string;
          };
          try {
            payload = JSON.parse(line.slice(6));
          } catch {
            continue; // a truncated chunk must not kill the whole answer
          }
          if (payload.delta) setAnswer((a) => a + payload.delta);
          if (payload.sources) setSources(payload.sources);
          if (payload.error) setError(payload.error);
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError((err as Error).message);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  async function copyAnswer() {
    await copyText(answer);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-2 text-2xl font-bold">{t('Inbox assistant')}</h1>
      <p className="mb-6 text-sm text-gray-600">
        Paste a buyer&apos;s question from your inbox — get a Bengali answer
        grounded in your catalogue and policies, ready to copy back. Tone rules
        live in{' '}
        <Link href="/dashboard/settings" className="text-blue-600 hover:underline">
          Shop settings
        </Link>
        .
      </p>

      <form onSubmit={ask} className="mb-6">
        <textarea
          required
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="ভাই আর্চার সি৬ এর দাম কত? warranty কতদিন?"
          className="mb-3 w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!streaming && question.trim().length === 0}
          className={`rounded-md px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
            streaming ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
          }`}
        >
          {streaming ? (
            <span className="flex items-center justify-center gap-1.5">
              <StopIcon size={12} /> {t('Stop')}
            </span>
          ) : (
            t('Get answer')
          )}
        </button>
      </form>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{t(error)}</p>
      )}

      {(answer || streaming) && (
        <div className="mb-4 rounded-xl border border-gray-200 bg-white p-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">
              {t('Answer')}
            </span>
            {answer && !streaming && (
              <button
                onClick={copyAnswer}
                className="rounded-md bg-gray-100 px-3 py-1 text-sm font-medium hover:bg-gray-200"
              >
                {copied ? (
                  <span className="flex items-center gap-1.5">
                    <CheckIcon size={13} strokeWidth={3} /> {t('Copied')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <CopyIcon size={13} /> {t('Copy')}
                  </span>
                )}
              </button>
            )}
          </div>
          <p className="whitespace-pre-wrap leading-relaxed">
            {answer}
            {streaming && <span className="animate-pulse">▍</span>}
          </p>
        </div>
      )}

      {sources.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
            {t('Sources')}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {sources.map((source) => (
              <Link
                key={source.productId}
                href={`/dashboard/products/${source.productId}`}
                className="rounded-lg border border-gray-200 bg-white p-3 text-sm hover:border-blue-300"
              >
                <p className="font-medium leading-snug">{source.name}</p>
                <p className="mt-1 text-gray-500">
                  {source.pricePoisha !== null && formatTaka(source.pricePoisha)}
                  {source.condition && (
                    <span className="ml-2 text-xs">
                      {source.condition === 'new' ? 'New' : 'Pre-owned'}
                    </span>
                  )}
                </p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
