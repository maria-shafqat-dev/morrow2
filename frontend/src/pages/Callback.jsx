import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, LoaderCircle, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLanguage } from '../i18n/LanguageContext';
import { Logo } from '../components/ui';
import api from '../api/axios';
import { consumeSocialOAuthState } from '../api/socialOAuth';
import './Callback.css';

const PLATFORM_LABELS = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  tiktok: 'TikTok',
};

const dashboardUrl = (platform, success, error) => {
  const url = new URL('/dashboard', window.location.origin);
  url.searchParams.set('connection_success', String(success));
  url.searchParams.set('platform', platform);
  if (error) url.searchParams.set('error', error);
  return url.toString();
};

function Callback() {
  const { platform } = useParams();
  const { t } = useLanguage();
  const [phase, setPhase] = useState('connecting');
  const hasRun = useRef(false);

  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;

    const params = new URLSearchParams(window.location.search);
    const connectionSuccess = params.get('connection_success');
    const resultPlatform = params.get('platform') || platform;
    const resultError = params.get('error');

    if (connectionSuccess !== null) {
      const succeeded = connectionSuccess === 'true';
      setPhase(succeeded ? 'success' : 'error');
      window.history.replaceState({}, '', window.location.pathname);
      window.setTimeout(
        () => window.location.assign(dashboardUrl(resultPlatform, succeeded, resultError)),
        succeeded ? 2200 : 3000,
      );
      return;
    }

    const code = params.get('code');
    const state = params.get('state');
    const error = params.get('error');

    const fail = (message) => {
      toast.error(message);
      setPhase('error');
      window.setTimeout(
        () => window.location.assign(dashboardUrl(platform, false, error)),
        3000,
      );
    };

    if (error) {
      consumeSocialOAuthState(platform, state);
      fail(t('callback.errorBody'));
      return;
    }

    if (!code || !consumeSocialOAuthState(platform, state)) {
      console.error(`[CALLBACK] Missing code or invalid OAuth state for ${platform}`);
      fail(t('callback.errorBody'));
      return;
    }

    // Remove the short-lived provider code and state from browser history
    // before the authenticated backend exchange. The Morrow JWT stays in the
    // Authorization header added by the API client, never in a URL.
    window.history.replaceState({}, '', window.location.pathname);
    api.post(`/social/callback/${platform}`, { code, state })
      .then(({ data }) => {
        setPhase('success');
        window.setTimeout(
          () => window.location.assign(data.redirect_url),
          2200,
        );
      })
      .catch((err) => {
        fail(err.response?.data?.detail || t('callback.errorBody'));
      });
  }, [platform, t]);

  const platformName = PLATFORM_LABELS[platform] || platform;
  const Icon = phase === 'success' ? Check : phase === 'error' ? X : LoaderCircle;
  const title = phase === 'success'
    ? t('callback.successTitle')
    : phase === 'error'
      ? t('callback.errorTitle')
      : t('callback.connecting');

  return (
    <main className="social-callback-page">
      <section
        className={`social-callback-card social-callback-card--${phase}`}
        role="status"
        aria-live="polite"
      >
        <div className="social-callback-brand">
          <Logo size={34} />
        </div>
        <div className={`social-callback-icon social-callback-icon--${phase}`} aria-hidden="true">
          <Icon size={38} strokeWidth={2.2} />
        </div>
        <p className="social-callback-platform">{platformName} account</p>
        <h1>{title}</h1>
        {phase !== 'connecting' && (
          <p className="social-callback-message">
            {phase === 'success' ? t('callback.successBody') : t('callback.errorBody')}
          </p>
        )}
        {phase !== 'connecting' && (
          <p className="social-callback-redirect">{t('callback.redirecting')}</p>
        )}
      </section>
    </main>
  );
}

export default Callback;
