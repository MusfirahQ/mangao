import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { rs } from '../../lib/format.js';
import { EmptyState, Loading } from '../Common.jsx';

const dayLabel = (iso, days) => {
  const d = new Date(`${iso}T00:00:00`);
  return days <= 7 ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/** Bar chart of sales per day, drawn with plain HTML/CSS (no chart library). */
function SalesChart({ perDay, days }) {
  const max = Math.max(1, ...perDay.map((d) => d.sales));
  const best = perDay.reduce((b, d) => (d.sales > (b?.sales || 0) ? d : b), null);
  return (
    <figure className="sales-chart" aria-labelledby="salesChartCap">
      <figcaption id="salesChartCap" className="small text-body-secondary mb-2">
        Sales per day{best ? ` · best day ${dayLabel(best.date, 30)} (${rs(best.sales)})` : ''}
      </figcaption>
      <div className={`bars ${days > 7 ? 'many' : ''}`} role="list">
        {perDay.map((d, i) => (
          <div key={d.date} className="bar-col" role="listitem" aria-label={`${dayLabel(d.date, 30)}: ${rs(d.sales)} from ${d.orders} orders`}>
            <span className="bar-val" aria-hidden="true">{d.sales ? rs(d.sales).replace('Rs. ', '') : ''}</span>
            <span className="bar" style={{ height: `${Math.max(d.sales ? 3 : 0, (d.sales / max) * 100)}%` }} aria-hidden="true" title={`${rs(d.sales)} · ${d.orders} orders`} />
            <span className="bar-day" aria-hidden="true">{days > 7 && i % 3 !== 0 && i !== perDay.length - 1 ? '' : dayLabel(d.date, days)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

/** Sales tab: last 7 or 30 days. */
export default function SalesPanel() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { setData(await api(`/partner/stats?days=${days}`)); } catch (e) { setError(e.message); }
  }, [days]);
  useEffect(() => { setData(null); load(); }, [load]);

  return (
    <>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div className="seg-tabs m-0" role="group" aria-label="Time period">
          {[7, 30].map((n) => <button key={n} type="button" className="seg-tab" aria-pressed={days === n} onClick={() => setDays(n)}>Last {n} days</button>)}
        </div>
        <button type="button" className="btn btn-sm btn-outline-dark" onClick={load}><i className="bi bi-arrow-clockwise" aria-hidden="true" /> Refresh</button>
      </div>
      {error ? <EmptyState mood="sad" title="Could not load sales" text={error}><button type="button" className="btn btn-mango" onClick={load}>Try again</button></EmptyState>
        : !data ? <Loading text="Adding up your sales…" />
          : (
            <>
              <div className="sales-cards">
                <div className="stat"><strong>{data.totals.orders}</strong><span>Orders</span></div>
                <div className="stat"><strong>{rs(data.totals.sales)}</strong><span>Sales</span></div>
                <div className="stat"><strong>{rs(data.totals.commission)}</strong><span>Mangao commission</span></div>
                <div className="stat highlight"><strong>{rs(data.totals.payoutDue)}</strong><span>Payout due to you</span></div>
              </div>
              <section className="panel">
                <h2 className="panel-title">Sales</h2>
                {data.perDay?.some((d) => d.sales) ? <SalesChart perDay={data.perDay} days={data.days || days} /> : <p className="text-body-secondary mb-0">No completed orders in this period yet.</p>}
              </section>
              <div className="row g-3">
                <div className="col-lg-8">
                  <section className="panel h-100">
                    <h2 className="panel-title">Top items</h2>
                    {data.topItems?.length ? (
                      <div className="table-responsive">
                        <table className="table align-middle mb-0 dash-table">
                          <thead><tr><th scope="col">Item</th><th scope="col" className="text-end">Sold</th><th scope="col" className="text-end">Sales</th></tr></thead>
                          <tbody>{data.topItems.map((t, i) => (
                            <tr key={t.name}><td><span className="rank">{i + 1}</span> {t.name}</td><td className="text-end">{t.qty}</td><td className="text-end">{rs(t.sales)}</td></tr>
                          ))}</tbody>
                        </table>
                      </div>
                    ) : <p className="text-body-secondary mb-0">Nothing sold yet in this period.</p>}
                  </section>
                </div>
                <div className="col-lg-4">
                  <section className="panel h-100">
                    <h2 className="panel-title">Rating</h2>
                    <p className="big-rating mb-1">{data.rating?.count ? Number(data.rating.average).toFixed(1) : '—'} <i className="bi bi-star-fill" aria-hidden="true" /></p>
                    <p className="small text-body-secondary mb-0">{data.rating?.count ? `From ${data.rating.count} ratings` : 'No ratings yet'}</p>
                    {data.totals.activeOrders > 0 && <p className="small mt-3 mb-0"><i className="bi bi-hourglass-split" aria-hidden="true" /> {data.totals.activeOrders} orders still in progress are not counted yet.</p>}
                  </section>
                </div>
              </div>
            </>
          )}
    </>
  );
}
