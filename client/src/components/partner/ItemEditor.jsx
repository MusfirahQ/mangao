import { useState } from 'react';
import { api } from '../../lib/api.js';
import { CATEGORIES } from '../../lib/data.js';
import { rs } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import ImagePicker from '../ImagePicker.jsx';
import PortalModal from './PortalModal.jsx';

const MAX_GROUPS = 10;
const MAX_CHOICES = 20;
let keySeq = 0;
const k = () => `k${++keySeq}`;

const PRESETS = [
  { label: 'Size (Small / Regular / Large)', group: { name: 'Size', required: true, max: 1, choices: [['Small', 0], ['Regular', 150], ['Large', 300]] } },
  { label: 'Extra toppings', group: { name: 'Extra toppings', required: false, max: 3, choices: [['Extra cheese', 100], ['Jalapeños', 50], ['Mushrooms', 80]] } },
  { label: 'Spice level', group: { name: 'Spice level', required: true, max: 1, choices: [['Mild', 0], ['Medium', 0], ['Spicy', 0]] } },
  { label: 'Add a drink', group: { name: 'Add a drink', required: false, max: 1, choices: [['Coke', 120], ['Sprite', 120], ['Mineral water', 80]] } },
];

const fromServer = (groups = []) => groups.map((g) => ({
  key: k(), id: g.id, name: g.name, required: (g.min || 0) > 0, max: Math.max(1, g.max || 1),
  choices: (g.choices || []).map((c) => ({ key: k(), id: c.id, name: c.name, price: String(c.price ?? 0) })),
}));
const fromPreset = (p) => ({ key: k(), name: p.name, required: p.required, max: p.max, choices: p.choices.map(([name, price]) => ({ key: k(), name, price: String(price) })) });
const move = (list, i, d) => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

/** "Options & add-ons" editor: groups (Size, Toppings…) each with priced choices. */
function OptionsEditor({ groups, setGroups }) {
  const upd = (gi, patch) => setGroups(groups.map((g, i) => (i === gi ? { ...g, ...patch } : g)));
  const updChoice = (gi, ci, patch) => upd(gi, { choices: groups[gi].choices.map((c, i) => (i === ci ? { ...c, ...patch } : c)) });
  const addGroup = (g) => setGroups([...groups, g || { key: k(), name: '', required: false, max: 1, choices: [{ key: k(), name: '', price: '0' }] }]);
  return (
    <fieldset className="opt-editor">
      <legend className="h6 mb-1">Options &amp; add-ons <span className="opt">optional</span></legend>
      <p className="small text-body-secondary mb-2">Let customers choose a size, extras or a drink. Prices here are <strong>added</strong> to the item price.</p>

      {groups.map((g, gi) => {
        const n = gi + 1;
        return (
          <div key={g.key} className="opt-group">
            <div className="opt-group-head">
              <div className="flex-grow-1">
                <label htmlFor={`og-${g.key}`} className="form-label small mb-1">Group {n} name</label>
                <input id={`og-${g.key}`} className="form-control" maxLength={40} placeholder="e.g. Size" value={g.name} onChange={(e) => upd(gi, { name: e.target.value })} />
              </div>
              <div className="opt-order">
                <button type="button" className="btn btn-sm btn-outline-dark" aria-label={`Move group ${g.name || n} up`} disabled={gi === 0} onClick={() => setGroups(move(groups, gi, -1))}><i className="bi bi-arrow-up" aria-hidden="true" /></button>
                <button type="button" className="btn btn-sm btn-outline-dark" aria-label={`Move group ${g.name || n} down`} disabled={gi === groups.length - 1} onClick={() => setGroups(move(groups, gi, 1))}><i className="bi bi-arrow-down" aria-hidden="true" /></button>
                <button type="button" className="btn btn-sm btn-outline-danger" aria-label={`Remove group ${g.name || n}`} onClick={() => setGroups(groups.filter((_, i) => i !== gi))}><i className="bi bi-trash3" aria-hidden="true" /></button>
              </div>
            </div>
            <div className="opt-rules">
              <div className="form-check form-switch m-0">
                <input className="form-check-input" type="checkbox" role="switch" id={`ogr-${g.key}`} checked={g.required}
                  onChange={(e) => upd(gi, { required: e.target.checked })} />
                <label className="form-check-label" htmlFor={`ogr-${g.key}`}>Required (customer must choose)</label>
              </div>
              <div className="d-flex align-items-center gap-2">
                <label htmlFor={`ogm-${g.key}`} className="small mb-0">Customer can choose up to</label>
                <input id={`ogm-${g.key}`} type="number" min="1" max={Math.max(1, g.choices.length)} className="form-control form-control-sm num-sm" value={g.max}
                  onChange={(e) => upd(gi, { max: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
              </div>
            </div>
            <ul className="opt-choices" aria-label={`Choices for ${g.name || `group ${n}`}`}>
              {g.choices.map((c, ci) => (
                <li key={c.key} className="opt-choice">
                  <input className="form-control" maxLength={40} placeholder="Choice name, e.g. Large" aria-label={`Choice ${ci + 1} name`} value={c.name}
                    onChange={(e) => updChoice(gi, ci, { name: e.target.value })} />
                  <div className="input-group price-add">
                    <span className="input-group-text">+ Rs.</span>
                    <input type="number" min="0" max="10000" step="1" inputMode="numeric" className="form-control" aria-label={`Extra price for ${c.name || `choice ${ci + 1}`}`} value={c.price}
                      onChange={(e) => updChoice(gi, ci, { price: e.target.value })} />
                  </div>
                  <button type="button" className="btn btn-sm btn-link text-body px-1" aria-label={`Move ${c.name || 'choice'} up`} disabled={ci === 0}
                    onClick={() => upd(gi, { choices: move(g.choices, ci, -1) })}><i className="bi bi-chevron-up" aria-hidden="true" /></button>
                  <button type="button" className="btn btn-sm btn-link text-danger px-1" aria-label={`Remove ${c.name || 'choice'}`}
                    onClick={() => upd(gi, { choices: g.choices.filter((_, i) => i !== ci) })}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
            {g.choices.length < MAX_CHOICES && (
              <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => upd(gi, { choices: [...g.choices, { key: k(), name: '', price: '0' }] })}>
                <i className="bi bi-plus-lg" aria-hidden="true" /> Add choice
              </button>
            )}
          </div>
        );
      })}

      {groups.length < MAX_GROUPS && (
        <div className="opt-add">
          <button type="button" className="btn btn-dark" onClick={() => addGroup()}><i className="bi bi-plus-circle" aria-hidden="true" /> Add option group</button>
          <span className="small text-body-secondary">or quick add:</span>
          {PRESETS.map((p) => (
            <button key={p.label} type="button" className="btn btn-sm btn-outline-dark" onClick={() => addGroup(fromPreset(p.group))}>{p.label}</button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** Checks the groups and turns them into what the server expects. Returns { errors, value }. */
function cleanGroups(groups) {
  const errors = [];
  const value = groups.map((g, gi) => {
    const name = g.name.trim() || `Group ${gi + 1}`;
    if (!g.name.trim()) errors.push(`Give option group ${gi + 1} a name, e.g. Size.`);
    const choices = g.choices.filter((c) => c.name.trim() || Number(c.price));
    if (!choices.length) errors.push(`Add at least one choice to "${name}".`);
    choices.forEach((c, ci) => {
      if (!c.name.trim()) errors.push(`Choice ${ci + 1} in "${name}" needs a name.`);
      const p = Number(c.price || 0);
      if (!Number.isInteger(p) || p < 0 || p > 10000) errors.push(`Extra price for "${c.name || `choice ${ci + 1}`}" must be a whole number from 0 to 10,000.`);
    });
    const min = g.required ? 1 : 0;
    const max = Math.max(min, 1, Math.min(Number(g.max) || 1, choices.length || 1));
    return {
      ...(g.id ? { id: g.id } : {}), name: name.slice(0, 40), min, max,
      choices: choices.map((c) => ({ ...(c.id ? { id: c.id } : {}), name: c.name.trim().slice(0, 40), price: Math.round(Number(c.price || 0)) })),
    };
  });
  return { errors, value };
}

/** Add or edit one menu item in a dialog. */
export default function ItemEditor({ product, sections, defaultSection = '', onClose, onSaved }) {
  const { toast } = useUI();
  const editing = Boolean(product?.id);
  const [f, setF] = useState(() => ({
    name: product?.name || '', price: product?.price ? String(product.price) : '', section: product?.section || defaultSection,
    category: product?.category || 'food', description: product?.description || '', image: product?.image || '',
    featured: Boolean(product?.featured), isNew: editing ? Boolean(product?.isNew) : true, available: product ? product.available !== false : true,
  }));
  const [groups, setGroups] = useState(() => fromServer(product?.optionGroups));
  const [errs, setErrs] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setF({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const save = async (e) => {
    e.preventDefault();
    const x = [];
    if (f.name.trim().length < 2) x.push('Enter the item name.');
    const price = Number(f.price);
    if (!Number.isInteger(price) || price < 1 || price > 100000) x.push('Enter the price in rupees as a whole number, e.g. 650.');
    const og = cleanGroups(groups);
    x.push(...og.errors);
    setErrs(x);
    if (x.length) { document.getElementById('itemErrs')?.focus(); return; }
    const body = {
      name: f.name.trim(), price, section: f.section.trim() || 'Menu', category: f.category, description: f.description.trim(),
      featured: f.featured, isNew: f.isNew, available: f.available, optionGroups: og.value,
      ...(f.image !== (product?.image || '') ? { image: f.image } : {}),
    };
    setBusy(true);
    try {
      const res = editing
        ? await api(`/partner/products/${encodeURIComponent(product.id)}`, { method: 'PATCH', body })
        : await api('/partner/products', { method: 'POST', body });
      toast(editing ? `${body.name} saved` : `${body.name} added to your menu`, { icon: editing ? 'bi-check2-circle' : 'bi-plus-circle', type: 'ok' });
      onSaved(res.product);
    } catch (err) { setErrs([err.message]); } finally { setBusy(false); }
  };

  return (
    <PortalModal title={editing ? `Edit ${product.name}` : 'Add a menu item'} onClose={onClose} labelId="itemTitle"
      footer={<>
        <button type="button" className="btn btn-link text-body" onClick={onClose}>Cancel</button>
        <button type="submit" form="itemForm" className="btn btn-mango btn-lg" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add to menu'}</button>
      </>}>
      <form id="itemForm" noValidate onSubmit={save}>
        {errs.length > 0 && (
          <div id="itemErrs" className="form-error-summary" role="alert" tabIndex={-1}>
            <strong>Please fix:</strong><ul>{errs.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        )}
        <ImagePicker listingId={product?.id} label="Item photo" value={f.image} onChange={(image) => setF((cur) => ({ ...cur, image }))} hint="A clear photo sells more. Square photos look best." />
        <div className="row g-3 mt-1">
          <div className="col-sm-8"><label htmlFor="itName" className="form-label">Item name</label>
            <input id="itName" className="form-control form-control-lg" maxLength={80} placeholder="e.g. Zinger Burger" value={f.name} onChange={set('name')} /></div>
          <div className="col-sm-4"><label htmlFor="itPrice" className="form-label">Price (Rs.)</label>
            <input id="itPrice" type="number" min="1" step="1" inputMode="numeric" className="form-control form-control-lg" placeholder="650" value={f.price} onChange={set('price')} /></div>
          <div className="col-sm-6"><label htmlFor="itSection" className="form-label">Menu section</label>
            <input id="itSection" className="form-control" maxLength={40} placeholder="e.g. Burgers" list="itSectionList" value={f.section} onChange={set('section')} />
            <datalist id="itSectionList">{sections.map((s) => <option key={s} value={s} />)}</datalist></div>
          <div className="col-sm-6"><label htmlFor="itCat" className="form-label">Category</label>
            <select id="itCat" className="form-select" value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
          <div className="col-12"><label htmlFor="itDesc" className="form-label">Short description <span className="opt">optional</span></label>
            <textarea id="itDesc" className="form-control" rows={2} maxLength={200} placeholder="What's in it? e.g. Crispy chicken, lettuce, mayo" value={f.description} onChange={set('description')} /></div>
          <div className="col-12 d-flex flex-wrap gap-4">
            <div className="form-check form-switch"><input className="form-check-input" type="checkbox" role="switch" id="itAvail" checked={f.available} onChange={set('available')} /><label className="form-check-label" htmlFor="itAvail">Available now</label></div>
            <div className="form-check form-switch"><input className="form-check-input" type="checkbox" role="switch" id="itFeat" checked={f.featured} onChange={set('featured')} /><label className="form-check-label" htmlFor="itFeat">Popular (show at top)</label></div>
            <div className="form-check form-switch"><input className="form-check-input" type="checkbox" role="switch" id="itNew" checked={f.isNew} onChange={set('isNew')} /><label className="form-check-label" htmlFor="itNew">Show "New" badge</label></div>
          </div>
        </div>
        <hr />
        <OptionsEditor groups={groups} setGroups={setGroups} />
        {groups.length > 0 && Number(f.price) > 0 && (
          <p className="small text-body-secondary mt-2 mb-0">Example: {f.name || 'this item'} with the first choice of each required group costs{' '}
            <strong>{rs(Number(f.price) + groups.filter((g) => g.required).reduce((t, g) => t + (Number(g.choices[0]?.price) || 0), 0))}</strong>.</p>
        )}
      </form>
    </PortalModal>
  );
}
