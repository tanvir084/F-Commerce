'use client';

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError } from '@/lib/api';
import { CheckIcon, XIcon } from '@/components/icons';

interface DatasetInfo {
  file: string;
  isSample: boolean;
  total: number;
  tags: string[];
}

interface RunSummary {
  id: string;
  status: 'running' | 'done' | 'failed';
  progress: { done: number; total: number };
  passRate: number | null;
  passed: number;
  failed: number;
  llmId: string | null;
  datasetFile: string | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

type CheckOutcome = 'pass' | 'fail' | 'skip';

interface CaseResult {
  id: string;
  question: string;
  tags: string[];
  checks: Record<string, CheckOutcome>;
  passed: boolean;
  answer: string;
  citedProduct: string | null;
  expected: Record<string, unknown>;
  durationMs: number;
}

interface RunDetail extends RunSummary {
  cases: CaseResult[];
}

export default function EvalsPage() {
  const { t } = useT();
  const [dataset, setDataset] = useState<DatasetInfo | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [selected, setSelected] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [limit, setLimit] = useState<'10' | 'full'>('10');

  const refresh = useCallback(async () => {
    try {
      setRuns(await api<RunSummary[]>('/evals/runs'));
    } catch {
      /* dashboard polls; transient errors are fine */
    }
  }, []);

  useEffect(() => {
    api<DatasetInfo>('/evals/dataset').then(setDataset).catch(() => {});
    refresh();
  }, [refresh]);

  // Poll while any run is in progress (or a running run is open).
  const hasRunning = runs.some((r) => r.status === 'running');
  useEffect(() => {
    if (!hasRunning) return;
    const t = setInterval(() => {
      refresh();
      if (selected?.status === 'running') {
        api<RunDetail>(`/evals/runs/${selected.id}`).then(setSelected).catch(() => {});
      }
    }, 4000);
    return () => clearInterval(t);
  }, [hasRunning, selected?.id, selected?.status, refresh]);

  async function startRun() {
    setError(null);
    setStarting(true);
    try {
      await api('/evals/run', {
        method: 'POST',
        body: limit === 'full' ? {} : { limit: parseInt(limit, 10) },
      });
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not start the run'));
    } finally {
      setStarting(false);
    }
  }

  async function openRun(id: string) {
    try {
      setSelected(await api<RunDetail>(`/evals/runs/${id}`));
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not load the run'));
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-2 text-2xl font-bold">{t('Evals')}</h1>
      <p className="mb-1 text-sm text-gray-600">
        Runs every dataset question through the assistant and scores price,
        warranty, availability and groundedness — accuracy measured, not assumed.
      </p>
      {dataset && (
        <p className="mb-6 text-sm text-gray-500">
          Dataset: <span className="font-mono">{dataset.file}</span> ·{' '}
          {dataset.total} questions
          {dataset.isSample && (
            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
              SAMPLE DATA — replace with real inbox questions later
            </span>
          )}
        </p>
      )}

      <div className="mb-6 flex items-center gap-3">
        <select
          value={limit}
          onChange={(e) => setLimit(e.target.value as '10' | 'full')}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="10">Quick run (first 10)</option>
          <option value="full">Full run ({dataset?.total ?? '…'} — slow on local LLM)</option>
        </select>
        <button
          onClick={startRun}
          disabled={starting || hasRunning}
          className="rounded-md bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {hasRunning ? 'Run in progress…' : starting ? 'Starting…' : '▶ Run evals'}
        </button>
      </div>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Trend: newest runs first */}
      <div className="mb-6 overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-4 py-3">Started</th>
              <th className="px-4 py-3">Model</th>
              <th className="px-4 py-3">Progress</th>
              <th className="px-4 py-3">Pass rate</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {runs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                  No runs yet — seed the catalogue, re-ingest, then hit Run.
                </td>
              </tr>
            )}
            {runs.map((run) => (
              <tr key={run.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">{new Date(run.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3 font-mono text-xs">{run.llmId}</td>
                <td className="px-4 py-3">
                  {run.status === 'running' ? (
                    <span className="text-blue-600">
                      {run.progress?.done ?? 0}/{run.progress?.total ?? 0}…
                    </span>
                  ) : run.status === 'failed' ? (
                    <span className="text-red-600">failed</span>
                  ) : (
                    `${run.progress?.total ?? 0} cases`
                  )}
                </td>
                <td className="px-4 py-3">
                  {run.passRate !== null && <PassRateBadge rate={run.passRate} />}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => openRun(run.id)}
                    className="font-medium text-blue-600 hover:underline"
                  >
                    Details
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">
              Run details{' '}
              {selected.passRate !== null && <PassRateBadge rate={selected.passRate} />}
            </h2>
            <button
              onClick={() => setSelected(null)}
              className="text-sm text-gray-400 hover:text-gray-600"
            >
              ✕ Close
            </button>
          </div>
          {selected.error && (
            <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {selected.error}
            </p>
          )}
          <div className="space-y-2">
            {(selected.cases ?? []).map((c) => (
              <CaseRow key={c.id} result={c} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PassRateBadge({ rate }: { rate: number }) {
  const pct = Math.round(rate * 100);
  const color =
    pct >= 80
      ? 'bg-green-100 text-green-700'
      : pct >= 50
        ? 'bg-amber-100 text-amber-700'
        : 'bg-red-100 text-red-700';
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${color}`}>
      {pct}%
    </span>
  );
}

const CHECK_LABELS: Record<string, string> = {
  price: 'Price',
  warranty: 'Warranty',
  availability: 'Availability',
  groundedness: 'Source',
  facts: 'Facts',
};

function CaseRow({ result }: { result: CaseResult }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-lg border ${result.passed ? 'border-gray-200' : 'border-red-200 bg-red-50/40'}`}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-3 text-left"
      >
        <span className="text-sm">
          <span className="mr-1 inline-flex align-[-2px]">
            {result.passed ? (
              <CheckIcon size={14} strokeWidth={3} stroke="#16a34a" />
            ) : (
              <XIcon size={14} strokeWidth={3} stroke="#dc2626" />
            )}
          </span>
          {result.question}
        </span>
        <span className="flex flex-none gap-1">
          {Object.entries(result.checks)
            .filter(([, v]) => v !== 'skip')
            .map(([check, outcome]) => (
              <span
                key={check}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  outcome === 'pass'
                    ? 'bg-green-100 text-green-700'
                    : 'bg-red-100 text-red-700'
                }`}
              >
                {CHECK_LABELS[check] ?? check}
              </span>
            ))}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-gray-200 p-3 text-sm">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase text-gray-400">Expected</p>
            <pre className="overflow-x-auto rounded bg-gray-50 p-2 text-xs">
              {JSON.stringify(result.expected, null, 2)}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase text-gray-400">
              Answer {result.citedProduct && `(cited: ${result.citedProduct})`}
            </p>
            <p className="whitespace-pre-wrap rounded bg-gray-50 p-2">{result.answer}</p>
          </div>
          <p className="text-xs text-gray-400">
            {(result.durationMs / 1000).toFixed(1)}s · tags: {result.tags.join(', ')}
          </p>
        </div>
      )}
    </div>
  );
}
