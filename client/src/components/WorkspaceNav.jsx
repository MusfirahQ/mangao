import { useRef } from 'react';

export default function WorkspaceNav({ tabs, active, counts, onChange, label, panel, urgent }) {
  const refs = useRef({});
  const choose = (key) => {
    onChange(key);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const onKeyDown = (event) => {
    const index = tabs.findIndex(([key]) => key === active);
    const next = {
      ArrowDown: index + 1, ArrowRight: index + 1, ArrowUp: index - 1,
      ArrowLeft: index - 1, Home: 0, End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const [key] = tabs[(next + tabs.length) % tabs.length];
    choose(key);
    refs.current[key]?.focus();
  };

  return (
    <div className="work-nav">
      <div role="tablist" aria-orientation="vertical" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map(([key, name, icon]) => (
          <button key={key} ref={el => { refs.current[key] = el; }} type="button" role="tab"
            id={panel + key} aria-controls={panel} aria-selected={active === key}
            tabIndex={active === key ? 0 : -1} onClick={() => choose(key)}>
            <i className={`bi ${icon}`} aria-hidden="true" />{name}
            {counts[key] > 0 && <span className={`seg-count ${urgent && key === 'orders' ? 'hot' : ''}`}>{counts[key]}</span>}
          </button>
        ))}
      </div>
      <select className="form-select" aria-label={label} value={active} onChange={e => choose(e.target.value)}>
        {tabs.map(([key, name]) => (
          <option key={key} value={key}>{name}{counts[key] > 0 ? ` (${counts[key]})` : ''}</option>
        ))}
      </select>
    </div>
  );
}
