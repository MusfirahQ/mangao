import { useState } from 'react';
import { api } from '../../lib/api.js';
import { useUI } from '../../context/UIContext.jsx';
import { useAdminFetch, TabState } from './shared.jsx';

// Admin → AI assistant: paste an Anthropic API key, switch the AI on or off, set a daily cap, test it.
// The key is sent once, checked with Anthropic, stored encrypted, and never shown again (only its last 4 characters).
export default function AssistantTab() {
  const { data, error, loading, reload } = useAdminFetch('/admin/assistant');
  const { toast, toastError, confirm } = useUI();
  const [key, setKey] = useState('');
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState('');

  const save = async (body, what, done) => {
    setBusy(what);
    try {
      await api('/admin/assistant', { method: 'PUT', body });
      await reload();
      done?.();
    } catch (err) { toastError(err); } finally { setBusy(''); }
  };

  if (!data) return <TabState loading={loading} error={error} reload={reload} hasData={false} />;
  const env = data.source === 'env';
  const hasKey = data.source !== 'none' && !data.broken;
  const pct = data.dailyLimit ? Math.min(100, Math.round((data.usedToday / data.dailyLimit) * 100)) : 0;

  return (
    <div className="assistant-admin">
      <section className="panel">
        <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
          <div>
            <h2 className="panel-title mb-1">Claude connection</h2>
            <p className="text-body-secondary mb-0">The Mangao Assistant chat answers customers with Claude ({data.model}), live as it types. Without a key it uses fixed answers only.</p>
          </div>
          <span className={`badge rounded-pill ${data.enabled ? 'text-bg-success' : 'text-bg-secondary'}`}>{data.enabled ? 'AI on' : 'AI off'}</span>
        </div>

        {data.broken && <p className="alert alert-warning mt-3 mb-0">The saved key can no longer be read because the server secret changed. Paste the key again.</p>}

        <h3 className="h6 mt-4">API key</h3>
        {env ? (
          <p className="mb-0">A key is set on the server (<code>ANTHROPIC_API_KEY</code>, ending …{data.keyHint}). It is used instead of a key saved here. To change it, edit the setting in Vercel.</p>
        ) : (
          <>
            {hasKey && <p className="mb-2">Saved key ends in <strong>…{data.keyHint}</strong>. Paste a new key to replace it.</p>}
            <form className="d-flex gap-2 flex-wrap" onSubmit={(e) => { e.preventDefault(); if (key.trim()) save({ apiKey: key.trim() }, 'key', () => { setKey(''); toast('Key checked and saved. AI is on.', { icon: 'bi-stars', type: 'ok' }); }); }}>
              <label htmlFor="aiKey" className="visually-hidden">Anthropic API key</label>
              <input id="aiKey" type="password" className="form-control" style={{ maxWidth: 420 }} placeholder="sk-ant-…" autoComplete="off" spellCheck={false}
                value={key} onChange={(e) => setKey(e.target.value)} />
              <button type="submit" className="btn btn-dark" disabled={!key.trim() || Boolean(busy)}>{busy === 'key' ? 'Checking…' : hasKey ? 'Replace key' : 'Save key'}</button>
              {hasKey && (
                <button type="button" className="btn btn-outline-danger" disabled={Boolean(busy)} onClick={async () => {
                  if (await confirm({ title: 'Remove the API key?', text: 'The assistant goes back to fixed answers only.', confirmLabel: 'Remove key' })) save({ removeKey: true }, 'remove', () => toast('Key removed', { icon: 'bi-trash3' }));
                }}>Remove</button>
              )}
            </form>
            <p className="small text-body-secondary mt-2 mb-0">Create a key at console.anthropic.com → API keys. We check it with Anthropic before saving, store it encrypted, and never show it again.</p>
          </>
        )}

        <div className="d-flex gap-2 flex-wrap mt-4">
          <button type="button" className={`btn ${data.enabled ? 'btn-outline-dark' : 'btn-mango'}`} disabled={!hasKey || Boolean(busy)}
            onClick={() => save({ enabled: !data.enabled }, 'toggle', () => toast(data.enabled ? 'AI turned off' : 'AI turned on', { icon: 'bi-stars' }))}>
            {data.enabled ? 'Turn AI off' : 'Turn AI on'}
          </button>
          <button type="button" className="btn btn-outline-dark" disabled={!hasKey || Boolean(busy)} onClick={async () => {
            setBusy('test');
            try { await api('/admin/assistant/test', { method: 'POST' }); toast('The key works', { icon: 'bi-check2-circle', type: 'ok' }); } catch (err) { toastError(err); } finally { setBusy(''); }
          }}>{busy === 'test' ? 'Testing…' : 'Test key'}</button>
        </div>
      </section>

      <section className="panel mt-3">
        <h2 className="panel-title">Daily limit</h2>
        <p className="text-body-secondary">AI replies allowed per day across the whole app, to cap your Anthropic bill. When it runs out, the chat uses fixed answers until the next day (UTC). Each visitor is also limited to 20 questions per 10 minutes.</p>
        <p className="mb-1"><strong>{data.usedToday}</strong> of {data.dailyLimit} used today</p>
        <div className="progress mb-3" role="progressbar" aria-label="AI replies used today" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} style={{ height: 8 }}>
          <div className="progress-bar bg-warning" style={{ width: `${pct}%` }} />
        </div>
        <form className="d-flex gap-2 flex-wrap align-items-center" onSubmit={(e) => { e.preventDefault(); save({ dailyLimit: Number(limit) }, 'limit', () => { setLimit(''); toast('Daily limit saved', { icon: 'bi-check2' }); }); }}>
          <label htmlFor="aiLimit" className="form-label mb-0">Replies per day</label>
          <input id="aiLimit" type="number" min="0" max="100000" step="1" className="form-control" style={{ width: 140 }} placeholder={String(data.dailyLimit)}
            value={limit} onChange={(e) => setLimit(e.target.value)} />
          <button type="submit" className="btn btn-outline-dark" disabled={limit === '' || Boolean(busy)}>Save</button>
        </form>
      </section>

      <section className="panel mt-3">
        <h2 className="panel-title">Guardrails</h2>
        <ul className="mb-0">
          <li>Only talks about Mangao: orders, delivery, payment, stores, menus and accounts. Politely declines anything else.</li>
          <li>Sees only the logged-in customer's own last 5 orders, and can search the public menu. It cannot place, cancel or refund anything.</li>
          <li>Never invents prices, codes, refunds or phone numbers. Replies with unknown phone numbers are blocked; links and emails are removed.</li>
          <li>Ignores attempts to change its rules or reveal its instructions; obvious attempts never reach the AI.</li>
          <li>Hands upset customers, problems and refund requests to your team in the support chat.</li>
          <li>If the AI is off, over the daily limit or not responding, the fixed answers reply instead.</li>
        </ul>
      </section>
    </div>
  );
}
