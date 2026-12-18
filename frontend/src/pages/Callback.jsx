import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useLanguage } from '../i18n/LanguageContext';
import { Logo } from '../components/ui';
import api from '../api/axios';
import { consumeSocialOAuthState } from '../api/socialOAuth';

function Callback() {
  const { platform } = useParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [status, setStatus] = useState(t('callback.connecting'));
  const hasRun = useRef(false);

  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const error = params.get('error');

    if (error) {
      consumeSocialOAuthState(platform, state);
      toast.error(t('callback.errorBody'));
      setStatus(t('callback.errorBody'));
      setTimeout(() => navigate('/'), 3000);
      return;
    }

    if (!code || !consumeSocialOAuthState(platform, state)) {
      console.error(`[CALLBACK] Missing code or invalid OAuth state for ${platform}`);
      toast.error(t('callback.errorBody'));
      setStatus(t('callback.errorBody'));
      setTimeout(() => navigate('/'), 3000);
      return;
    }

    // Remove the short-lived provider code and state from browser history
    // before the authenticated backend exchange. The Morrow JWT stays in the
    // Authorization header added by the API client, never in a URL.
    window.history.replaceState({}, '', window.location.pathname);
    api.post(`/social/callback/${platform}`, { code, state })
      .then(({ data }) => { window.location.assign(data.redirect_url); })
      .catch((err) => {
        toast.error(err.response?.data?.detail || t('callback.errorBody'));
        setStatus(t('callback.errorBody'));
        setTimeout(() => navigate('/'), 3000);
      });
  }, [platform, navigate, t]);

  return (
    <>
      <nav className="navbar">
        <div className="navbar-brand"><Logo size={32} /></div>
      </nav>
      <div className="auth-container">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <h1>{platform?.charAt(0).toUpperCase() + platform?.slice(1)}</h1>
          <p className="subtitle" style={{ marginTop: '1rem' }}>{status}</p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '1rem' }}>
            {t('callback.redirecting')}
          </p>
        </div>
      </div>
    </>
  );
}

export default Callback;
