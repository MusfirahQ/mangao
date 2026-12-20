import { useState } from 'react';
import { api } from '../../lib/api.js';
import { fmtDate } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState } from '../Common.jsx';

const Stars = ({ n }) => (
  <span className="review-stars" role="img" aria-label={`${n} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((i) => <i key={i} className={`bi ${i <= n ? 'bi-star-fill' : 'bi-star'}`} aria-hidden="true" />)}
  </span>
);

function ReviewCard({ order: o, refresh }) {
  const { toast, toastError } = useUI();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(o.reviewReply || '');
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    if (text.trim().length < 2) return;
    setBusy(true);
    try {
      await api(`/orders/${encodeURIComponent(o.id)}/reply`, { method: 'POST', body: { reply: text.trim() } });
      toast('Reply posted', { icon: 'bi-reply', type: 'ok' });
      setOpen(false);
      refresh();
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  return (
    <article className="review-card">
      <div className="d-flex justify-content-between flex-wrap gap-2">
        <div><Stars n={o.rating} /> <strong className="ms-1">{o.contact?.name || 'Customer'}</strong></div>
        <span className="small text-body-secondary">{o.id} · {fmtDate(o.createdAt)}</span>
      </div>
      {o.review ? <p className="review-text">“{o.review}”</p> : <p className="review-text text-body-secondary">No written review.</p>}
      <p className="small text-body-secondary mb-2">{o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</p>
      {o.reviewReply && !open && (
        <div className="review-reply"><span className="small fw-semibold">Your reply</span><p className="mb-0">{o.reviewReply}</p></div>
      )}
      {open ? (
        <form onSubmit={send} className="mt-2">
          <label htmlFor={`rr-${o.id}`} className="form-label small">Your reply (customers can see it)</label>
          <textarea id={`rr-${o.id}`} className="form-control" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="Thank you for your order! We are glad you liked it." autoFocus />
          <div className="d-flex gap-2 mt-2">
            <button type="submit" className="btn btn-dark" disabled={busy || text.trim().length < 2}>{busy ? 'Posting…' : 'Post reply'}</button>
            <button type="button" className="btn btn-link text-body" onClick={() => { setOpen(false); setText(o.reviewReply || ''); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-sm btn-outline-dark mt-2" onClick={() => setOpen(true)}>
          <i className="bi bi-reply" aria-hidden="true" /> {o.reviewReply ? 'Edit reply' : 'Reply'}
        </button>
      )}
    </article>
  );
}

/** Reviews tab: customer ratings from this store's orders, newest first, with replies. */
export default function ReviewsPanel({ store, orders, refresh }) {
  const [filter, setFilter] = useState('all');
  const rated = orders.filter((o) => o.rating).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const list = filter === 'unanswered' ? rated.filter((o) => !o.reviewReply) : filter === 'low' ? rated.filter((o) => o.rating <= 3) : rated;
  const avg = rated.length ? rated.reduce((t, o) => t + o.rating, 0) / rated.length : 0;
  if (!rated.length) return <EmptyState title="No reviews yet" text="When customers rate their orders, the reviews show up here so you can reply." />;
  return (
    <>
      <div className="stat-row portal-stats">
        <div className="stat"><strong>{store.ratings ? Number(store.rating).toFixed(1) : avg.toFixed(1)} <i className="bi bi-star-fill text-warning" aria-hidden="true" /></strong><span>Average rating</span></div>
        <div className="stat"><strong>{rated.length}</strong><span>Recent ratings</span></div>
        <div className="stat"><strong>{rated.filter((o) => !o.reviewReply && o.review).length}</strong><span>Waiting for a reply</span></div>
      </div>
      <div className="chip-row mb-3" role="group" aria-label="Show reviews">
        {[['all', 'All'], ['unanswered', 'Not replied'], ['low', '3 stars or less']].map(([key, label]) => (
          <button key={key} type="button" className={`chip ${filter === key ? 'active' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
        ))}
      </div>
      {list.length ? list.map((o) => <ReviewCard key={o.id} order={o} refresh={refresh} />) : <p className="text-body-secondary">No reviews here.</p>}
    </>
  );
}
