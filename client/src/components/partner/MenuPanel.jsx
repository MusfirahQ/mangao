import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.js';
import { rs } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState, ImgTile } from '../Common.jsx';
import ItemEditor from './ItemEditor.jsx';

/** Menu tab: items grouped by section, search, availability switches, bulk sold-out, add/edit dialog, ordering. */
export default function MenuPanel({ products: initial, refresh }) {
  const { toast, toastError, confirm } = useUI();
  const [products, setProducts] = useState(initial);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null); // product, or { section } for a new item
  useEffect(() => { setProducts(initial); }, [initial]);

  const sections = useMemo(() => {
    const map = new Map();
    products.forEach((p) => { const s = p.section || 'Menu'; if (!map.has(s)) map.set(s, []); map.get(s).push(p); });
    return [...map.entries()];
  }, [products]);
  const term = q.trim().toLowerCase();
  const shown = term
    ? sections.map(([s, list]) => [s, list.filter((p) => `${p.name} ${p.description || ''} ${s}`.toLowerCase().includes(term))]).filter(([, l]) => l.length)
    : sections;

  const patch = async (p, body, msg) => {
    setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, ...body } : x)));
    try { await api(`/partner/products/${encodeURIComponent(p.id)}`, { method: 'PATCH', body }); toast(msg, { icon: 'bi-check2' }); refresh(); } catch (e) { toastError(e); refresh(); }
  };
  const remove = async (p) => {
    if (!(await confirm({ title: `Delete ${p.name}?`, text: 'It will be removed from your menu. You can turn it off with the Available switch instead.', confirmLabel: 'Delete' }))) return;
    try { await api(`/partner/products/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); toast(`${p.name} deleted`, { icon: 'bi-trash3' }); refresh(); } catch (e) { toastError(e); }
  };
  const bulk = async (section, list, available) => {
    const ids = list.map((p) => p.id);
    setProducts((all) => all.map((x) => (ids.includes(x.id) ? { ...x, available } : x)));
    try {
      await api('/partner/products/availability', { method: 'POST', body: { ids, available } });
      toast(available ? `${section} is back in stock` : `${section} marked sold out`, { icon: available ? 'bi-check2-circle' : 'bi-slash-circle', type: 'ok' });
      refresh();
    } catch (e) { toastError(e); refresh(); }
  };
  const moveItem = async (p, dir) => {
    // swap with the neighbour in the same section, then save the whole order
    const list = [...products];
    const i = list.findIndex((x) => x.id === p.id);
    let j = i + dir;
    while (j >= 0 && j < list.length && (list[j].section || 'Menu') !== (p.section || 'Menu')) j += dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setProducts(list);
    try { await api('/partner/products/reorder', { method: 'POST', body: { ids: list.map((x) => x.id) } }); refresh(); } catch (e) { toastError(e); refresh(); }
  };
  const saved = () => { setEditing(null); refresh(); };

  return (
    <>
      <div className="menu-toolbar">
        <button type="button" className="btn btn-mango btn-lg" onClick={() => setEditing({ section: sections[0]?.[0] || '' })}>
          <i className="bi bi-plus-circle" aria-hidden="true" /> Add item
        </button>
        <div className="menu-search">
          <label htmlFor="menuSearch" className="visually-hidden">Search your menu</label>
          <i className="bi bi-search" aria-hidden="true" />
          <input id="menuSearch" type="search" className="form-control" placeholder="Search your menu" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="small text-body-secondary" aria-live="polite">{products.length} items · {products.filter((p) => !p.available).length} sold out</span>
      </div>

      {!products.length ? (
        <EmptyState title="Your menu is empty" text="Add your first item. A photo, name and price is all you need.">
          <button type="button" className="btn btn-mango btn-lg" onClick={() => setEditing({ section: '' })}>Add first item</button>
        </EmptyState>
      ) : !shown.length ? (
        <p className="text-body-secondary">No items match “{q}”.</p>
      ) : shown.map(([section, list]) => {
        const allOut = list.every((p) => !p.available);
        return (
          <section key={section} className="panel menu-section" aria-labelledby={`sec-${section}`}>
            <div className="menu-section-head">
              <h2 className="panel-title mb-0" id={`sec-${section}`}>{section} <span className="seg-count">{list.length}</span></h2>
              <div className="d-flex flex-wrap gap-2">
                <button type="button" className={`btn btn-sm ${allOut ? 'btn-dark' : 'btn-outline-danger'}`} onClick={() => bulk(section, list, allOut)}>
                  <i className={`bi ${allOut ? 'bi-arrow-counterclockwise' : 'bi-slash-circle'}`} aria-hidden="true" /> {allOut ? 'Back in stock' : 'Mark section sold out'}
                </button>
                <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => setEditing({ section })}><i className="bi bi-plus-lg" aria-hidden="true" /> Add to {section}</button>
              </div>
            </div>
            <ul className="menu-list">
              {list.map((p, idx) => (
                <li key={p.id} className={`menu-row ${p.available ? '' : 'sold-out'}`}>
                  <ImgTile image={p.image} listingId={p.id} cat={p.category} className="menu-thumb" />
                  <div className="menu-info">
                    <strong>{p.name}</strong>
                    <span className="small text-body-secondary">
                      {rs(p.price)}
                      {p.optionGroups?.length > 0 && ` · ${p.optionGroups.map((g) => g.name).join(', ')}`}
                      {p.featured && ' · Popular'}{p.isNew && ' · New'}
                    </span>
                  </div>
                  <div className="form-check form-switch m-0 menu-avail">
                    <input className="form-check-input" type="checkbox" role="switch" id={`av-${p.id}`} checked={p.available}
                      onChange={(e) => patch(p, { available: e.target.checked }, `${p.name} is ${e.target.checked ? 'available' : 'sold out'}`)} />
                    <label className="form-check-label small" htmlFor={`av-${p.id}`}>{p.available ? 'Available' : 'Sold out'}</label>
                  </div>
                  <div className="menu-actions">
                    {!term && (
                      <>
                        <button type="button" className="btn btn-sm btn-link text-body" aria-label={`Move ${p.name} up`} disabled={idx === 0} onClick={() => moveItem(p, -1)}><i className="bi bi-arrow-up" aria-hidden="true" /></button>
                        <button type="button" className="btn btn-sm btn-link text-body" aria-label={`Move ${p.name} down`} disabled={idx === list.length - 1} onClick={() => moveItem(p, 1)}><i className="bi bi-arrow-down" aria-hidden="true" /></button>
                      </>
                    )}
                    <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => setEditing(p)}><i className="bi bi-pencil" aria-hidden="true" /> Edit</button>
                    <button type="button" className="btn btn-sm btn-outline-danger" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}><i className="bi bi-trash3" aria-hidden="true" /></button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {editing && (
        <ItemEditor product={editing.id ? editing : null} defaultSection={editing.section || ''} sections={sections.map(([s]) => s)}
          onClose={() => setEditing(null)} onSaved={saved} />
      )}
    </>
  );
}
