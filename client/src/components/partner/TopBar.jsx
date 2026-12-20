import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { browserPermission, requestBrowserPermission, primeAudio, notify } from '../../lib/notify.js';
import { useUI } from '../../context/UIContext.jsx';
import { VendorLogo } from '../Common.jsx';
import { SoundToggle } from '../NotificationHost.jsx';

/** Store name, the big open/closed switch, sound and desktop-alert controls. */
export default function TopBar({ store: s, onStore }) {
  const { toast, toastError } = useUI();
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState(browserPermission());
  const accepting = s.acceptingOrders ?? s.isOpen;

  const toggle = async () => {
    primeAudio();
    setBusy(true);
    try {
      const res = await api('/partner/store', { method: 'PATCH', body: { isOpen: !accepting } });
      onStore(res.store);
      toast(!accepting ? 'You are taking orders now' : 'Your store is closed. No new orders will come in.', { icon: !accepting ? 'bi-door-open' : 'bi-door-closed', type: 'ok' });
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const enableAlerts = async () => {
    primeAudio();
    const p = await requestBrowserPermission();
    setPerm(p);
    if (p === 'granted') notify({ kind: 'message', title: 'Desktop alerts are on', body: 'You will get a pop-up for new orders even when this tab is in the background.' });
    else if (p === 'denied') toast('Alerts are blocked. Allow notifications for this site in your browser settings.', { icon: 'bi-bell-slash', type: 'err', ms: 6000 });
  };

  // What the owner sees under the switch
  let stateText;
  let stateClass;
  if (s.status === 'suspended') { stateText = 'Your store is suspended. Customers cannot see it.'; stateClass = 'off'; }
  else if (!accepting) { stateText = 'Closed. Turn on when you are ready to take orders.'; stateClass = 'off'; }
  else if (!s.isOpen) {
    const when = s.openText && /^opens/i.test(s.openText) ? ` — ${s.openText.charAt(0).toLowerCase()}${s.openText.slice(1)}` : '';
    stateText = `Closed by your opening hours${when}`; stateClass = 'hours';
  } else { stateText = `${s.openText && s.openText !== 'Open' ? s.openText : 'Open'} — new orders will come in`; stateClass = 'on'; }

  return (
    <header className="portal-top">
      <div className="portal-id">
        <VendorLogo vendor={s} style={{ width: 56, height: 56, fontSize: '1.2rem' }} />
        <div>
          <h1 id="partnerTitle" className="portal-name">{s.name}</h1>
          <p className="portal-sub">{s.kind} · {s.area}
            {s.status === 'active' && <> · <Link to={`/store/${s.id}`}>View store</Link></>}
          </p>
        </div>
      </div>
      <div className={`open-switch ${stateClass}`}>
        <button type="button" role="switch" aria-checked={accepting} aria-describedby="openStateText" className="big-switch" disabled={busy || s.status === 'suspended'} onClick={toggle}>
          <span className="big-switch-track" aria-hidden="true"><span className="big-switch-thumb" /></span>
          <span className="big-switch-label">{accepting ? 'Taking orders' : 'Closed'}</span>
        </button>
        <p id="openStateText" className="open-state" aria-live="polite">{stateText}</p>
      </div>
      <details className="portal-alerts">
        <summary>Sound and notifications</summary>
        <div className="portal-tools">
          <SoundToggle testKind="order" />
          {perm === 'default' && (
            <button type="button" className="btn btn-outline-dark" onClick={enableAlerts}><i className="bi bi-window-stack" aria-hidden="true" /> Enable desktop alerts</button>
          )}
          {perm === 'denied' && <span className="small text-body-secondary"><i className="bi bi-bell-slash" aria-hidden="true" /> Desktop alerts blocked in browser</span>}
        </div>
      </details>
    </header>
  );
}
