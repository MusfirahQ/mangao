import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getNotifications, subscribeNotifications, dismissNotification, setNavigator, openHref,
  getSoundSettings, setSoundSettings, subscribeSound, playSound, primeAudio,
} from '../lib/notify.js';

const AUTO_HIDE_MS = 8000;
const MAX_VISIBLE = 4;
const AVATAR = {
  order: { bg: '#F5A900', fg: '#202124' },
  assign: { bg: '#F07824', fg: '#fff' },
  status: { bg: '#347A54', fg: '#fff' },
  message: { bg: '#202124', fg: '#fff' },
};
// order stages: each has its own colour, so the popup is recognisable at a glance
const STAGE_TONE = {
  placed: { bg: '#F5A900', fg: '#202124' },
  accepted: { bg: '#2F6FD6', fg: '#fff' },
  preparing: { bg: '#E07A1F', fg: '#fff' },
  ready: { bg: '#8A4FD8', fg: '#fff' },
  on_the_way: { bg: '#1F8A70', fg: '#fff' },
  delivered: { bg: '#2E9D5B', fg: '#fff' },
  cancelled: { bg: '#B3261E', fg: '#fff' },
};

/** "Placed → Accepted → Preparing → On the way → Delivered" with the current step lit. */
function StageBar({ stage }) {
  if (!stage?.steps?.length || stage.at < 0) return null;
  const tone = STAGE_TONE[stage.tone] || STAGE_TONE.accepted;
  return (
    <div className="nh-stage" role="img" aria-label={`Step ${stage.at + 1} of ${stage.steps.length}: ${stage.steps[stage.at]}`}>
      <div className="nh-stage-bar">
        {stage.steps.map((label, i) => (
          <span key={label} className={`nh-stage-seg ${i <= stage.at ? 'done' : ''}`} style={i <= stage.at ? { background: tone.bg } : undefined} />
        ))}
      </div>
      <span className="nh-stage-text">Step {stage.at + 1} of {stage.steps.length} · {stage.steps[stage.at]}</span>
    </div>
  );
}

function Card({ n }) {
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(() => dismissNotification(n.id), 180);
  };
  useEffect(() => {
    if (n.sticky) return undefined;
    const t = setTimeout(close, AUTO_HIDE_MS);
    return () => clearTimeout(t);
  }, [n.id, n.sticky]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = () => { if (n.href) { openHref(n.href); close(); } };
  const a = (n.stage && STAGE_TONE[n.stage.tone]) || AVATAR[n.kind] || AVATAR.message;
  return (
    <div className={`nh-card nh-${n.kind} ${n.stage ? `nh-stage-${n.stage.tone}` : ''} ${leaving ? 'leaving' : ''} ${n.href ? 'clickable' : ''}`} onClick={open}>
      <span className="nh-avatar" style={{ background: a.bg, color: a.fg }} aria-hidden="true"><i className={`bi ${n.icon}`} /></span>
      <div className="nh-main">
        <div className="nh-head">
          {n.href
            ? <button type="button" className="nh-title nh-title-btn" onClick={(e) => { e.stopPropagation(); open(); }}>{n.title}</button>
            : <strong className="nh-title">{n.title}</strong>}
          <span className="nh-time">now</span>
        </div>
        {n.body && <p className="nh-body">{n.body}</p>}
        <StageBar stage={n.stage} />
        {n.actions?.length > 0 && (
          <div className="nh-actions">
            {n.actions.map((act) => (
              <button key={act.label} type="button" className={`btn btn-sm ${act.primary ? 'btn-mango' : 'btn-outline-dark'}`}
                onClick={(e) => { e.stopPropagation(); act.onClick?.(); if (act.href) openHref(act.href); close(); }}>{act.label}</button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="nh-close" aria-label="Close notification" onClick={(e) => { e.stopPropagation(); close(); }}>
        <i className="bi bi-x-lg" aria-hidden="true" />
      </button>
    </div>
  );
}

/** WhatsApp-Web-style popups for notify(). Mount once in the app layout. */
export default function NotificationHost() {
  const navigate = useNavigate();
  const list = useSyncExternalStore(subscribeNotifications, getNotifications, getNotifications);
  useEffect(() => { setNavigator(navigate); return () => setNavigator(null); }, [navigate]);
  const visible = list.slice(-MAX_VISIBLE);
  return (
    <div className="nh-stack" aria-live="polite" aria-relevant="additions" aria-label="Notifications">
      {visible.map((n) => <Card key={n.id} n={n} />)}
    </div>
  );
}

/** Bell button to turn Mangao sounds on/off, plus a "Test sound" button. */
export function SoundToggle({ testKind = 'order', className = '' }) {
  const s = useSyncExternalStore(subscribeSound, getSoundSettings, getSoundSettings);
  const toggle = () => {
    primeAudio();
    setSoundSettings({ on: !s.on });
    if (!s.on) setTimeout(() => playSound('status', { force: true }), 30);
  };
  return (
    <div className={`sound-toggle ${className}`} role="group" aria-label="Alert sound">
      <button type="button" className={`btn ${s.on ? 'btn-outline-dark' : 'btn-outline-danger'}`} aria-pressed={s.on} onClick={toggle}
        title={s.on ? 'Sound is on. Tap to mute.' : 'Sound is off. Tap to turn on.'}>
        <i className={`bi ${s.on ? 'bi-bell-fill' : 'bi-bell-slash-fill'}`} aria-hidden="true" />
        <span>{s.on ? 'Sound on' : 'Sound off'}</span>
      </button>
      <button type="button" className="btn btn-outline-dark" onClick={() => { primeAudio(); playSound(testKind, { force: true }); }}>
        <i className="bi bi-volume-up" aria-hidden="true" /><span>Test sound</span>
      </button>
    </div>
  );
}
