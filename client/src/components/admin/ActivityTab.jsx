import { useMemo, useState } from 'react';
import { fmtDate } from '../../lib/format.js';
import { EmptyState } from '../Common.jsx';
import { useAdminFetch, TabState } from './shared.jsx';

function detailsText(d) {
  if (d == null || d === '') return '';
  if (typeof d !== 'object') return String(d);
  return Object.entries(d).map(([k, v]) => `${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : v}`).join(' · ');
}
const actionText = (a) => String(a || '').replace(/[._]/g, ' ');

export default function ActivityTab() {
  const { data, error, loading, reload } = useAdminFetch('/admin/audit?limit=200');
  const [q, setQ] = useState('');
  const entries = useMemo(() => {
    const t = q.trim().toLowerCase();
    return [...(data?.entries || [])]
      .sort((a, b) => new Date(b.at) - new Date(a.at))
      .filter((e) => !t || [e.actorEmail, e.action, e.target, detailsText(e.details)].some((x) => String(x || '').toLowerCase().includes(t)));
  }, [data, q]);
  return (
    <>
      <div className="adm-filters panel">
        <div className="adm-filter-grow">
          <label className="form-label small" htmlFor="alSearch">Search the activity log</label>
          <input id="alSearch" type="search" className="form-control" placeholder="Admin email, action or target" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="align-self-end adm-filter-btn"><button type="button" className="btn btn-outline-dark" onClick={reload}><i className="bi bi-arrow-clockwise" aria-hidden="true" />Refresh</button></div>
      </div>
      <TabState loading={loading} error={error} reload={reload} hasData={Boolean(data)}>
        {entries.length ? (
          <div className="table-responsive panel p-0">
            <table className="table align-middle mb-0 dash-table adm-table">
              <caption className="visually-hidden">Admin actions, newest first</caption>
              <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Details</th></tr></thead>
              <tbody>{entries.map((e) => (
                <tr key={e.id}>
                  <td data-label="When" className="small text-nowrap">{fmtDate(e.at)}</td>
                  <td data-label="Who" className="small">{e.actorEmail || 'System'}</td>
                  <td data-label="Action"><span className="adm-action">{actionText(e.action)}</span></td>
                  <td data-label="Target" className="small">{e.target}</td>
                  <td data-label="Details" className="small text-body-secondary adm-details">{detailsText(e.details)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState title="Nothing logged yet" text="Admin actions such as approving stores and settling payments appear here." />}
      </TabState>
    </>
  );
}
