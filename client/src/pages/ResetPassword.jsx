import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth, homeFor } from '../context/AuthContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import { EmptyState, Loading } from '../components/Common.jsx';
import Mangi from '../components/Mangi.jsx';
import useTitle from '../lib/useTitle.js';

/** /reset/:token — the link our team sends after checking it's really you. */
export default function ResetPassword() {
  useTitle('Set a new password — Mangao');
  const { token } = useParams();
  const { resetPassword } = useAuth();
  const { toast } = useUI();
  const navigate = useNavigate();
  const [check, setCheck] = useState({ state: 'loading' });
  const [pw, setPw] = useState({ next: '', again: '' });
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api(`/auth/reset/${encodeURIComponent(token)}`)
      .then((res) => { if (live) setCheck(res.valid ? { state: 'ok', email: res.email } : { state: 'bad', text: 'This reset link is not valid.' }); })
      .catch((err) => { if (live) setCheck({ state: 'bad', text: err.message }); });
    return () => { live = false; };
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    const x = {};
    if (pw.next.length < 8) x.next = 'Use at least 8 characters.';
    if (!pw.again) x.again = 'Type the new password again.';
    else if (pw.again !== pw.next) x.again = 'The two passwords do not match.';
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true); setServerErr('');
    try {
      const user = await resetPassword(token, pw.next);
      toast('Your password was changed. You are now logged in.', { icon: 'bi-shield-check', type: 'ok', ms: 4500 });
      navigate(homeFor(user), { replace: true });
    } catch (err) { setServerErr(err.message); } finally { setBusy(false); }
  };

  if (check.state === 'loading') return <Loading text="Checking your reset link…" />;
  if (check.state === 'bad') {
    return (
      <section className="container-xl page-pad narrow" aria-labelledby="resetTitle">
        <EmptyState mood="sad" title="This reset link doesn't work" text={`${check.text} Links expire after a while and work only once. Ask for a new one from the log in page.`}>
          <Link to="/login" className="btn btn-mango">Go to log in</Link>
        </EmptyState>
      </section>
    );
  }

  const field = (k, label, extra) => (
    <div className="mb-3">
      <label htmlFor={`rp-${k}`} className="form-label">{label}</label>
      <input id={`rp-${k}`} type="password" autoComplete="new-password" className={`form-control ${errs[k] ? 'is-invalid' : ''}`}
        aria-invalid={Boolean(errs[k])} aria-describedby={`rp-${k}-err${extra ? ` rp-${k}-help` : ''}`} value={pw[k]}
        onChange={(e) => { setPw({ ...pw, [k]: e.target.value }); setErrs({ ...errs, [k]: undefined }); }} />
      {extra && <div className="form-text" id={`rp-${k}-help`}>{extra}</div>}
      <div className="invalid-feedback" id={`rp-${k}-err`}>{errs[k]}</div>
    </div>
  );

  return (
    <section className="container-xl page-pad auth-wrap" aria-labelledby="resetTitle">
      <div className="auth-card">
        <div className="auth-mangi" aria-hidden="true"><Mangi mood="wave" /></div>
        <h1 id="resetTitle" className="h3 text-center">Set a new password</h1>
        <p className="page-sub text-center mb-3">For the account <strong>{check.email}</strong></p>
        <form noValidate onSubmit={submit}>
          {serverErr && <div className="form-error-summary" role="alert">{serverErr}</div>}
          {field('next', 'New password', 'At least 8 characters.')}
          {field('again', 'Type it again')}
          <button type="submit" className="btn btn-mango btn-lg w-100" disabled={busy}>
            {busy ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Saving…</> : 'Save and log in'}
          </button>
        </form>
      </div>
    </section>
  );
}
