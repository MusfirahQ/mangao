import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { EMAIL_RE, PHONE_RE, normPhone } from '../lib/format.js';
import { useAuth, homeFor } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import { useUI } from '../context/UIContext.jsx';
import Mangi from '../components/Mangi.jsx';
import useTitle from '../lib/useTitle.js';

/** "Forgot password?": an admin checks it's really you, then sends a reset link. */
function ForgotForm({ initialEmail, onBack }) {
  const [f, setF] = useState({ email: initialEmail || '', phone: '', note: '' });
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErrs({ ...errs, [k]: undefined }); };

  const submit = async (e) => {
    e.preventDefault();
    const x = {};
    if (!EMAIL_RE.test(f.email.trim())) x.email = 'Enter the email you log in with.';
    if (f.phone.trim() && !PHONE_RE.test(normPhone(f.phone.trim()))) x.phone = 'Enter a Pakistani mobile number like 0300 1234567.';
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true); setServerErr('');
    try {
      await api('/auth/forgot', { method: 'POST', body: { email: f.email.trim(), phone: f.phone.trim(), note: f.note.trim() } });
      setSent(true);
    } catch (err) { setServerErr(err.message); } finally { setBusy(false); }
  };

  if (sent) {
    return (
      <div className="forgot-done" role="status">
        <i className="bi bi-envelope-check" aria-hidden="true" />
        <p className="mb-3">Thanks. Our team will check it's you and send a reset link to your email or WhatsApp.</p>
        <button type="button" className="btn btn-outline-dark w-100" onClick={onBack}>Back to log in</button>
      </div>
    );
  }
  return (
    <form noValidate onSubmit={submit} aria-labelledby="forgotTitle">
      <h2 className="h5" id="forgotTitle">Reset your password</h2>
      <p className="small text-body-secondary">Tell us who you are. Our team checks it's really you, then sends you a link to set a new password.</p>
      {serverErr && <div className="form-error-summary" role="alert">{serverErr}</div>}
      <div className="mb-3">
        <label htmlFor="fg-email" className="form-label">Email <span className="req">required</span></label>
        <input id="fg-email" type="email" autoComplete="email" className={`form-control ${errs.email ? 'is-invalid' : ''}`} aria-invalid={Boolean(errs.email)} aria-describedby="fg-email-err" value={f.email} onChange={set('email')} />
        <div className="invalid-feedback" id="fg-email-err">{errs.email}</div>
      </div>
      <div className="mb-3">
        <label htmlFor="fg-phone" className="form-label">Mobile number <span className="opt">optional</span></label>
        <input id="fg-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="03XX XXXXXXX" className={`form-control ${errs.phone ? 'is-invalid' : ''}`} aria-invalid={Boolean(errs.phone)} aria-describedby="fg-phone-help fg-phone-err" value={f.phone} onChange={set('phone')} />
        <div className="form-text" id="fg-phone-help">Helps us reach you on WhatsApp.</div>
        <div className="invalid-feedback" id="fg-phone-err">{errs.phone}</div>
      </div>
      <div className="mb-3">
        <label htmlFor="fg-note" className="form-label">Anything that helps us check it's you <span className="opt">optional</span></label>
        <textarea id="fg-note" className="form-control" rows={2} maxLength={300} placeholder="e.g. My last order was a pizza on Friday" value={f.note} onChange={set('note')} />
      </div>
      <button type="submit" className="btn btn-mango btn-lg w-100" disabled={busy}>
        {busy ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Sending…</> : 'Ask for a reset link'}
      </button>
      <button type="button" className="btn btn-link w-100 mt-2 text-body" onClick={onBack}>Back to log in</button>
    </form>
  );
}

export default function Login() {
  useTitle('Log in — Mangao');
  const { login, register } = useAuth();
  const { toast } = useUI();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;
  const [tab, setTab] = useState('login');
  const [forgot, setForgot] = useState(false);
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErrs({ ...errs, [k]: undefined }); };

  const submit = async (e) => {
    e.preventDefault();
    const x = {};
    if (tab === 'register' && f.name.trim().length < 2) x.name = 'Enter your name (at least 2 characters).';
    if (!EMAIL_RE.test(f.email.trim())) x.email = 'Enter an email like name@example.com.';
    if (tab === 'register' && f.phone.trim() && !PHONE_RE.test(normPhone(f.phone.trim()))) x.phone = 'Enter a Pakistani mobile number like 0300 1234567.';
    if (!f.password) x.password = 'Enter your password.';
    else if (tab === 'register' && f.password.length < 8) x.password = 'Use at least 8 characters.';
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true); setServerErr('');
    try {
      const user = tab === 'login'
        ? await login(f.email.trim(), f.password)
        : await register({ name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), password: f.password });
      toast(tab === 'login' ? `Welcome back, ${user.name.split(' ')[0]}` : `Welcome to Mangao, ${user.name.split(' ')[0]}!`, { icon: 'bi-emoji-smile', type: 'ok' });
      navigate(from && from !== '/login' ? from : homeFor(user), { replace: true });
    } catch (err) { setServerErr(err.message); } finally { setBusy(false); }
  };

  const input = (k, label, props = {}, extra = null) => (
    <div className="mb-3">
      <label htmlFor={`au-${k}`} className="form-label">{label}</label>
      <input id={`au-${k}`} className={`form-control ${errs[k] ? 'is-invalid' : ''}`} value={f[k]} onChange={set(k)} aria-invalid={Boolean(errs[k])} {...props} />
      {extra}
      <div className="invalid-feedback">{errs[k]}</div>
    </div>
  );

  return (
    <section className="container-xl page-pad auth-wrap" aria-labelledby="authTitle">
      <div className="auth-card">
        <div className="auth-mangi" aria-hidden="true"><Mangi mood="wave" /></div>
        <h1 id="authTitle" className="h3 text-center">Welcome to Mangao</h1>
        <p className="page-sub text-center mb-3">{location.state?.reason || 'Log in or create an account to order.'}</p>
        {!forgot && <div className="seg-tabs w-100" role="tablist" aria-label="Log in or sign up">
          <button type="button" role="tab" className="seg-tab flex-fill justify-content-center" aria-selected={tab === 'login'} onClick={() => { setTab('login'); setErrs({}); setServerErr(''); }}>Log in</button>
          <button type="button" role="tab" className="seg-tab flex-fill justify-content-center" aria-selected={tab === 'register'} onClick={() => { setTab('register'); setErrs({}); setServerErr(''); }}>Create account</button>
        </div>}
        {forgot ? <ForgotForm initialEmail={f.email} onBack={() => setForgot(false)} /> : (
        <form role="tabpanel" noValidate onSubmit={submit}>
          {serverErr && <div className="form-error-summary" role="alert">{serverErr}</div>}
          {tab === 'register' && input('name', 'Full name', { autoComplete: 'name', maxLength: 60 })}
          {input('email', 'Email', { type: 'email', autoComplete: 'email' })}
          {tab === 'register' && input('phone', <>Mobile number <span className="opt">optional</span></>, { type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '03XX XXXXXXX' })}
          {input('password', 'Password', { type: 'password', autoComplete: tab === 'login' ? 'current-password' : 'new-password' },
            tab === 'register' ? <div className="form-text">At least 8 characters.</div> : null)}
          <button type="submit" className="btn btn-mango btn-lg w-100" disabled={busy}>
            {busy ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Please wait…</> : tab === 'login' ? 'Log in' : 'Create account'}
          </button>
          {tab === 'login' && <button type="button" className="btn btn-link w-100 mt-2 forgot-link" onClick={() => { setForgot(true); setServerErr(''); }}>Forgot password?</button>}
        </form>
        )}
        <p className="tiny-note text-center mt-3">Own a restaurant or shop? Create an account, then go to <Link to="/partner">Partner with us</Link>.</p>
      </div>
    </section>
  );
}
