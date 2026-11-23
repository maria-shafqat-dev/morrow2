// Centralized client-side auth helpers.
// NOTE: This only validates token *presence* and *expiry* (JWT `exp`).
// Real authorization is always enforced by the backend via the
// Authorization header. This guard exists purely to prevent
// unauthenticated users from seeing authenticated UI.

export function getToken() {
  try {
    return localStorage.getItem('brandora_token');
  } catch {
    return null;
  }
}

export function isTokenValid(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1]));
    if (payload.exp && Date.now() / 1000 > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

export function isAuthenticated() {
  return isLocalUiPreview() || isTokenValid(getToken());
}

// An opt-in loopback-only visual preview that lets UI work continue without a
// real account or backend credentials. Normal local development uses the
// backend; preview mode must be explicitly enabled in this tab's session.
export function isLocalUiPreview() {
  try {
    if (typeof window === 'undefined') return false;
    const isLoopback = window.location.hostname === 'localhost'
      || window.location.hostname === '127.0.0.1';
    if (!isLoopback) return false;
    return window.sessionStorage.getItem('morrow_ui_preview') === 'true';
  } catch {
    return false;
  }
}

export function clearLocalUiPreview() {
  try {
    window.sessionStorage.removeItem('morrow_ui_preview');
  } catch {
    // Ignore storage errors; this preview is optional.
  }
}

export function clearAuth() {
  localStorage.removeItem('brandora_token');
  localStorage.removeItem('brandora_user');
}
