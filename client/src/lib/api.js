// Calls the Express API. Throws an Error with the server's message (and `.status`) when something fails.
export const OFFLINE_MESSAGE = 'No internet connection. Check your connection and try again.';
export const LOGIN_AGAIN_MESSAGE = 'Please log in again.';

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: method !== 'GET' ? { 'Content-Type': 'application/json' } : {},
      body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    const err = new Error(OFFLINE_MESSAGE);
    err.status = 0;
    throw err;
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }
  if (!res.ok) {
    // A 401 outside the auth routes means the session ended (logged out elsewhere, account disabled, cookie expired).
    // Auth routes keep the server's own message, e.g. "Wrong email or password".
    const sessionEnded = res.status === 401 && !path.startsWith('/auth/');
    const err = new Error(sessionEnded ? LOGIN_AGAIN_MESSAGE : (data.error || 'Something went wrong. Please try again.'));
    err.status = res.status;
    if (sessionEnded) {
      try { window.dispatchEvent(new CustomEvent('mangao:session-ended', { detail: { path } })); } catch { /* old browser */ }
    }
    throw err;
  }
  return data;
}
