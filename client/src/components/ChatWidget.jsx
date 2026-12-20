import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Mangi from './Mangi.jsx';

// "Mangao Assistant": answers questions about orders and deliveries (POST /api/support/assistant/stream, live).
const STORE_KEY = 'mangao.assistant';
const MAX_LEN = 500;
const HANDOFF = 'Talk to a person';
const STARTERS = ['Where is my order?', 'Delivery fees', 'Cancel an order', 'Payment options', HANDOFF];
const GREETING = 'Hi! I’m the Mangao Assistant. Ask me about your orders, delivery, cancelling or paying.';
const NOTE = 'This assistant only answers questions about Mangao orders and deliveries.';
const CHANGE_EVENT = 'mangao:assistant-change';

function loadChat() {
  try {
    const v = JSON.parse(sessionStorage.getItem(STORE_KEY));
    return Array.isArray(v) ? v.filter((m) => m && typeof m.text === 'string' && ['user', 'assistant'].includes(m.role)).slice(-40) : [];
  } catch { return []; }
}
function saveChat(msgs) {
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(msgs.slice(-40))); } catch { /* storage blocked */ }
}

/** Keeps the conversation in sessionStorage, shared by every ChatPanel on the page. */
function useAssistantChat() {
  const [messages, setMessagesState] = useState(loadChat);
  useEffect(() => {
    const sync = () => setMessagesState(loadChat());
    window.addEventListener(CHANGE_EVENT, sync);
    return () => window.removeEventListener(CHANGE_EVENT, sync);
  }, []);
  const setMessages = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(loadChat()) : updater;
    saveChat(next);
    setMessagesState(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [messages, setMessages];
}

/** Only internal paths (/orders) or https links become clickable. */
function SafeLink({ link, onNavigate }) {
  const label = String(link?.label || '').slice(0, 60);
  const href = String(link?.href || '');
  if (!label) return null;
  if (href.startsWith('/') && !href.startsWith('//')) {
    return <Link className="chat-link-btn" to={href} onClick={onNavigate}>{label}<i className="bi bi-arrow-right-short" aria-hidden="true" /></Link>;
  }
  if (/^https:\/\//i.test(href)) {
    return <a className="chat-link-btn" href={href} target="_blank" rel="noopener noreferrer">{label}<i className="bi bi-box-arrow-up-right" aria-hidden="true" /><span className="visually-hidden"> (opens in a new tab)</span></a>;
  }
  return null;
}

/**
 * Asks the assistant and streams the reply as it is written (Server-Sent Events over fetch).
 * onText gets live text; resolves with the final checked reply, which replaces the live text.
 * Falls back to the plain JSON endpoint if streaming isn't available.
 */
async function askStreaming(body, onText) {
  let res;
  try {
    res = await fetch('/api/support/assistant/stream', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body), credentials: 'same-origin',
    });
  } catch {
    return api('/support/assistant', { method: 'POST', body });
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.includes('text/event-stream') || !res.body) {
    if (res.status === 404 || (res.ok && !type.includes('text/event-stream'))) return api('/support/assistant', { method: 'POST', body });
    let data = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    const err = new Error(data.error || 'Something went wrong. Please try again.');
    err.status = res.status;
    throw err;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      const event = (block.match(/^event: (.+)$/m) || [])[1];
      const raw = (block.match(/^data: (.*)$/m) || [])[1];
      let data;
      try { data = JSON.parse(raw); } catch { continue; }
      if (event === 'delta' && typeof data.t === 'string') onText(data.t);
      else if (event === 'done') { reader.cancel().catch(() => {}); return data; }
      else if (event === 'error') { const err = new Error(data.error || 'Something went wrong. Please try again.'); err.status = 500; throw err; }
    }
  }
  const err = new Error('The answer was cut off. Please try again.');
  err.status = 503;
  throw err;
}

/**
 * The assistant conversation. Used in the floating widget and inline on the Help page.
 * Props: `onClose` (shows a close button), `titleId` (id for the heading), `inputRef`, `compact`.
 */
export function ChatPanel({ onClose, titleId, inputRef: outerInputRef, className = '' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const autoId = useId();
  const headingId = titleId || `cp-${autoId}`;
  const inputId = `ci-${autoId}`;
  const [messages, setMessages] = useAssistantChat();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(''); // the reply as it is being written (not saved)
  const logRef = useRef(null);
  const localInput = useRef(null);
  const inputRef = outerInputRef || localInput;

  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [messages, busy]);

  const goHuman = () => {
    onClose?.();
    if (user) navigate('/help#chat');
    else navigate('/login', { state: { from: '/help', reason: 'Log in to chat with the Mangao team.' } });
  };

  const send = async (raw) => {
    const clean = String(raw || '').trim().slice(0, MAX_LEN);
    if (!clean || busy) return;
    setText('');
    const userMsg = { role: 'user', text: clean, at: Date.now() };
    if (clean === HANDOFF) {
      setMessages((m) => [...m, userMsg, {
        role: 'assistant', at: Date.now(), handoff: true,
        text: user ? 'Sure. The Mangao team replies in the Help chat, usually within a few minutes during the day.' : 'Sure. Log in first, then you can chat with the Mangao team on the Help page.',
      }]);
      return;
    }
    const before = loadChat();
    const history = before.filter((m) => !m.error).slice(-8).map((m) => ({ role: m.role, text: String(m.text).slice(0, MAX_LEN) }));
    setMessages([...before, userMsg]);
    setBusy(true);
    setLive('');
    try {
      const res = await askStreaming({ message: clean, history }, (t) => setLive((v) => v + t));
      setMessages((m) => [...m, {
        role: 'assistant', at: Date.now(),
        text: String(res.reply || 'Sorry, I don’t have an answer for that.'),
        suggestions: Array.isArray(res.suggestions) ? res.suggestions.filter((s) => typeof s === 'string').slice(0, 5) : [],
        links: Array.isArray(res.links) ? res.links.slice(0, 4) : [],
        handoff: Boolean(res.handoff),
      }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'assistant', error: true, at: Date.now(), text: err.message, handoff: err.status >= 500 }]);
    } finally {
      setLive('');
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const clear = () => { setMessages([]); setText(''); inputRef.current?.focus(); };
  const last = messages[messages.length - 1];
  const chips = !messages.length ? STARTERS : (last?.role === 'assistant' && !busy ? (last.suggestions || []) : []);

  return (
    <div className={`chat-assist ${className}`}>
      <div className="chat-assist-head">
        <span className="chat-avatar" aria-hidden="true"><Mangi mood="help" /></span>
        <div className="flex-grow-1">
          <h2 className="chat-assist-title" id={headingId}>Mangao Assistant</h2>
          <small className="text-body-secondary">Automatic answers, any time</small>
        </div>
        {messages.length > 0 && <button type="button" className="btn btn-sm btn-link text-body chat-clear" onClick={clear}>Clear chat</button>}
        {onClose && <button type="button" className="btn-close" aria-label="Close assistant" onClick={onClose} />}
      </div>
      <p className="chat-assist-note"><i className="bi bi-info-circle" aria-hidden="true" /> {NOTE}</p>
      <div className="chat-log chat-assist-log" ref={logRef} role="log" aria-live="polite" aria-relevant="additions" aria-labelledby={headingId}>
        <div className="msg bot">{GREETING}</div>
        {messages.map((m, i) => (
          <div key={`${m.at}-${i}`} className={`msg ${m.role === 'user' ? 'user' : 'bot'} ${m.error ? 'msg-error' : ''}`}>
            {m.role === 'assistant' && <span className="visually-hidden">Assistant: </span>}
            {m.text}
            {m.links?.length > 0 && <span className="chat-links">{m.links.map((l, j) => <SafeLink key={j} link={l} onNavigate={onClose} />)}</span>}
            {m.handoff && i === messages.length - 1 && (
              <span className="chat-links">
                <button type="button" className="chat-link-btn chat-handoff" onClick={goHuman}><i className="bi bi-people" aria-hidden="true" />{user ? 'Chat with our team' : 'Log in to chat with our team'}</button>
              </span>
            )}
          </div>
        ))}
        {busy && live && <div className="msg bot chat-live" aria-hidden="true">{live}<span className="chat-caret" /></div>}
        {busy && (
          <div className={`msg bot chat-typing ${live ? 'visually-hidden' : ''}`} role="status">
            <span className="visually-hidden">The assistant is typing…</span>
            <span className="dots" aria-hidden="true"><span /><span /><span /></span>
          </div>
        )}
      </div>
      {chips.length > 0 && (
        <div className="chat-quick" role="group" aria-label="Suggested questions">
          {chips.map((c) => <button key={c} type="button" onClick={() => send(c)}>{c}</button>)}
        </div>
      )}
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <label htmlFor={inputId} className="visually-hidden">Ask the assistant a question</label>
        <input id={inputId} ref={inputRef} className="form-control" maxLength={MAX_LEN} placeholder="Ask about an order or delivery" autoComplete="off"
          value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="send" />
        <button type="submit" className="btn btn-mango" aria-label="Send question" disabled={busy || !text.trim()}><i className="bi bi-send-fill" aria-hidden="true" /></button>
      </form>
      {text.length > MAX_LEN - 50 && <p className="chat-count" aria-live="polite">{text.length} / {MAX_LEN}</p>}
    </div>
  );
}

const HIDE_ON = ['/admin', '/partner', '/rider', '/help'];

/** Assistant launcher in the mobile navigation or floating on desktop. */
export default function ChatWidget() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  const fabRef = useRef(null);
  const inputRef = useRef(null);
  const titleId = useId();
  const hidden = HIDE_ON.some((p) => location.pathname.startsWith(p));
  const onCheckout = location.pathname.startsWith('/checkout');

  const close = useCallback(() => { setOpen(false); setTimeout(() => fabRef.current?.focus(), 0); }, []);
  useEffect(() => { if (hidden) setOpen(false); }, [hidden]);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 30); }, [open]);

  // Esc closes; Tab stays inside the panel (focus trap-lite)
  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const lastEl = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
    else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
  };

  if (hidden) return null;
  return (
    <div className={`chat-widget ${onCheckout ? 'on-checkout' : ''}`}>
      {open && (
        <div className="chat-widget-panel" role="dialog" aria-modal="false" aria-labelledby={titleId} ref={panelRef} onKeyDown={onKeyDown} id="assistantPanel">
          <ChatPanel onClose={close} titleId={titleId} inputRef={inputRef} />
        </div>
      )}
      <button type="button" ref={fabRef} className={`chat-fab ${open ? 'open' : ''}`} aria-expanded={open} aria-controls="assistantPanel"
        aria-label={open ? 'Close the Mangao Assistant' : 'Help: ask the Mangao Assistant'} onClick={() => (open ? close() : setOpen(true))}>
        {open ? <i className="bi bi-x-lg" aria-hidden="true" /> : <Mangi mood="help" className="help-icon" />}
        {!open && <span className="chat-fab-label">Help</span>}
      </button>
    </div>
  );
}
