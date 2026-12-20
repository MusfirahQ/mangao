import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { fmtDate } from '../../lib/format.js';
import usePolling from '../../lib/usePolling.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState, Loading } from '../Common.jsx';

function TicketCard({ t, refresh }) {
  const { toast, toastError } = useUI();
  const [reply, setReply] = useState(t.reply || '');
  const [busy, setBusy] = useState(false);
  const resolved = t.status === 'resolved';
  const send = async (status) => {
    if (status === 'resolved' && !reply.trim()) return toastError(new Error('Write a reply first.'));
    setBusy(true);
    try {
      await api(`/admin/tickets/${encodeURIComponent(t.id)}`, { method: 'POST', body: { reply: reply.trim(), status } });
      toast(status === 'resolved' ? `${t.id} resolved` : `${t.id} reopened`, { type: 'ok' });
      refresh();
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  return (
    <article className="order-card">
      <div className="order-top">
        <div><p className="order-title">{t.id} · {t.type}</p><span className="order-meta">{t.userName} ({t.userEmail}) · {fmtDate(t.createdAt)}{t.order && ` · order ${t.order}`}</span></div>
        <span className={`status-tag ${resolved ? 'done' : ''}`}>{resolved ? 'Resolved' : 'Open'}</span>
      </div>
      <p className="mt-2 mb-2">{t.description}</p>
      <form className="ticket-form d-flex gap-2 flex-wrap" onSubmit={(e) => { e.preventDefault(); send('resolved'); }}>
        <label className="visually-hidden" htmlFor={`tr-${t.id}`}>Reply to {t.userName}</label>
        <input id={`tr-${t.id}`} className="form-control flex-grow-1" style={{ minWidth: 220 }} maxLength={1000} placeholder="Reply to the customer" value={reply} onChange={(e) => setReply(e.target.value)} />
        <button type="submit" className="btn btn-dark" disabled={busy}>{resolved ? 'Update reply' : 'Reply and resolve'}</button>
        {resolved && <button type="button" className="btn btn-outline-dark" disabled={busy} onClick={() => send('open')}>Reopen</button>}
      </form>
    </article>
  );
}

function Messages({ conversations }) {
  const { toastError } = useUI();
  const [sel, setSel] = useState(null);
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState('');
  const log = useRef(null);
  const load = useCallback(async () => {
    if (!sel) return;
    try { setMessages((await api(`/admin/messages/${encodeURIComponent(sel)}`)).messages); } catch (err) { toastError(err); }
  }, [sel, toastError]);
  useEffect(() => { setMessages(null); load(); }, [load]);
  usePolling(load, 8000, Boolean(sel));
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages]);
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try { setMessages((await api(`/admin/messages/${encodeURIComponent(sel)}`, { method: 'POST', body: { body: text.trim() } })).messages); setText(''); } catch (err) { toastError(err); }
  };
  const selected = conversations.find((c) => c.userId === sel);
  return (
    <div className="admin-chat">
      <div className="panel p-0 convo-list">
        {conversations.length ? conversations.map((c) => (
          <button key={c.userId} type="button" className={`convo ${sel === c.userId ? 'active' : ''}`} aria-pressed={sel === c.userId} onClick={() => setSel(c.userId)}>
            <strong>{c.name}</strong><small>{c.email}</small>
            <small>{fmtDate(c.lastAt)}{c.lastFrom === 'user' && <> · <span className="text-danger fw-semibold">waiting for reply</span></>}</small>
          </button>
        )) : <p className="p-3 mb-0 text-body-secondary">No conversations yet.</p>}
      </div>
      <div className="panel chat-panel admin-thread">
        {sel ? (
          <>
            {selected && <div className="chat-head"><div><strong>{selected.name}</strong><br /><small className="text-body-secondary">{selected.email}</small></div></div>}
            <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label={`Messages with ${selected?.name || 'customer'}`}>
              {!messages ? <Loading /> : messages.map((m) => (
                <div key={m.id} className={`msg ${m.from === 'support' ? 'user' : 'bot'}`}>{m.body}<span className="msg-time">{m.from === 'support' ? 'Mangao team' : 'Customer'} · {fmtDate(m.createdAt)}</span></div>
              ))}
            </div>
            <form className="chat-input" onSubmit={send}>
              <label htmlFor="adminReply" className="visually-hidden">Reply</label>
              <input id="adminReply" className="form-control" maxLength={1000} placeholder="Write a reply" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
              <button type="submit" className="btn btn-mango" aria-label="Send reply"><i className="bi bi-send-fill" aria-hidden="true" /></button>
            </form>
          </>
        ) : <EmptyState title="Choose a conversation" text="Pick a customer to read and reply." />}
      </div>
    </div>
  );
}

export default function SupportTab({ tickets, conversations, refresh }) {
  const [view, setView] = useState('tickets');
  const open = tickets.filter((t) => t.status !== 'resolved').length;
  const waiting = conversations.filter((c) => c.lastFrom === 'user').length;
  return (
    <>
      <div className="seg-tabs" role="group" aria-label="Support view">
        <button type="button" className="seg-tab" aria-pressed={view === 'tickets'} aria-selected={view === 'tickets'} onClick={() => setView('tickets')}>Problem reports<span className="seg-count">{open}</span></button>
        <button type="button" className="seg-tab" aria-pressed={view === 'chat'} aria-selected={view === 'chat'} onClick={() => setView('chat')}>Chats<span className="seg-count">{waiting}</span></button>
      </div>
      {view === 'tickets'
        ? (tickets.length ? tickets.map((t) => <TicketCard key={t.id} t={t} refresh={refresh} />) : <EmptyState title="No reports" text="Problem reports from customers appear here." />)
        : <Messages conversations={conversations} />}
    </>
  );
}
