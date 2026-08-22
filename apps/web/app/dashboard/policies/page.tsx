'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useConfirm } from '@/components/ConfirmDialog';

interface Policy {
  id: string;
  title: string;
  body: string;
}

const field =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

export default function PoliciesPage() {
  const { confirm, dialog } = useConfirm();
  const { t } = useT();
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPolicies(await api<Policy[]>('/policies'));
    } catch {
      setError(t('Could not load policies — is the API running?'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (editingId) {
        await api(`/policies/${editingId}`, { method: 'PATCH', body: { title, body } });
      } else {
        await api('/policies', { method: 'POST', body: { title, body } });
      }
      setTitle('');
      setBody('');
      setEditingId(null);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(policy: Policy) {
    if (!(await confirm(`${t('Delete this policy?')} — ${policy.title}`, { danger: true }))) return;
    try {
      await api(`/policies/${policy.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? t(err.message) : t('Could not save'));
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-grotesk mb-2 text-2xl font-bold">{t('Policies')}</h1>
      <p className="mb-6 text-sm text-gray-600">
        {t('Delivery terms, advance payment rules, service scope — the inbox assistant answers buyer questions from these entries.')}
      </p>

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <form
        onSubmit={submit}
        className="mb-6 space-y-3 rounded-xl border border-gray-200 bg-white p-5"
      >
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder='Title — e.g. "Delivery" or "Advance payment"'
          className={field}
        />
        <textarea
          required
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="ঢাকার ভিতরে courier ৳80, ১-২ দিন। ঢাকার বাইরে ৳150…"
          className={field}
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? 'Saving…' : editingId ? 'Update policy' : 'Add policy'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('');
                setBody('');
              }}
              className="rounded-md px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {policies === null && !error && (
        <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
      )}
      {policies?.length === 0 && (
        <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          No policies yet — start with Delivery and Advance payment.
        </p>
      )}

      <div className="space-y-3">
        {policies?.map((policy) => (
          <div key={policy.id} className="rounded-xl border border-gray-200 bg-white p-5">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="font-semibold">{policy.title}</h2>
              <div className="text-sm">
                <button
                  onClick={() => {
                    setEditingId(policy.id);
                    setTitle(policy.title);
                    setBody(policy.body);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="mr-3 font-medium text-blue-600 hover:underline"
                >
                  Edit
                </button>
                <button
                  onClick={() => remove(policy)}
                  className="font-medium text-red-600 hover:underline"
                >
                  Delete
                </button>
              </div>
            </div>
            <p className="whitespace-pre-wrap text-sm text-gray-700">{policy.body}</p>
          </div>
        ))}
      </div>
      {dialog}
    </div>
  );
}
