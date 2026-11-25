import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Building2, Camera, ChevronRight, KeyRound, LogOut, Save, UserRound, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api, { extractApiError } from '../api/axios';
import { useLanguage } from '../i18n/LanguageContext';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';
import WorkspaceShell from '../components/WorkspaceShell';
import './Profile.css';

async function prepareAvatar(file) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image smaller than 10 MB.');
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, (size - width) / 2, (size - height) / 2, width, height);
  bitmap.close();
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not prepare that image.')), 'image/jpeg', 0.82);
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(blob);
  });
}

function initials(name) {
  return (name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
}

function memberSince(value, language) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(date);
}

export default function Profile({ user, onLogout }) {
  const { t, language, setLanguage } = useLanguage();
  const fileRef = useRef(null);
  const [profileUser, setProfileUser] = useState(user || {});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [displayName, setDisplayName] = useState(user?.display_name || user?.username || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');

  useEffect(() => {
    let cancelled = false;
    api.get('/auth/me')
      .then((userResponse) => {
        if (cancelled) return;
        const refreshedUser = { ...user, ...userResponse.data };
        setProfileUser(refreshedUser);
      })
      .catch((error) => {
        if (!cancelled && error.response?.status !== 401) toast.error(t('profile.loadError'));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setDisplayName(profileUser.display_name || profileUser.username || '');
    setAvatarUrl(profileUser.avatar_url || '');
  }, [profileUser.display_name, profileUser.username, profileUser.avatar_url]);

  const handlePhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setSaving(true);
    try {
      const preparedAvatar = await prepareAvatar(file);
      setAvatarUrl(preparedAvatar);
      const payload = {
        display_name: profileUser.display_name || profileUser.username || 'User',
        avatar_data_url: preparedAvatar,
      };
      const { data } = await api.patch('/user/account', payload, { timeout: 30000 });
      const nextUser = { ...profileUser, ...data };
      setProfileUser(nextUser);
      window.dispatchEvent(new CustomEvent('brandora:user-updated', { detail: data }));
      toast.success('Profile photo updated.');
    } catch (error) {
      setAvatarUrl(profileUser.avatar_url || '');
      toast.error(extractApiError(error, 'Could not upload your profile photo.'));
    } finally {
      setSaving(false);
    }
  };

  const saveAccount = async (event) => {
    event.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      toast.error('Enter a name for your account.');
      return;
    }
    setSaving(true);
    try {
      const payload = { display_name: cleanName };
      if (avatarUrl !== (profileUser.avatar_url || '')) {
        if (avatarUrl) payload.avatar_data_url = avatarUrl;
        else payload.remove_avatar = true;
      }
      const { data } = await api.patch('/user/account', payload, { timeout: 30000 });
      const nextUser = { ...profileUser, ...data };
      setProfileUser(nextUser);
      window.dispatchEvent(new CustomEvent('brandora:user-updated', { detail: data }));
      toast.success('Account profile saved.');
    } catch (error) {
      toast.error(extractApiError(error, 'Could not save your account profile.'));
    } finally {
      setSaving(false);
    }
  };

  const cancelChanges = () => {
    setDisplayName(profileUser.display_name || profileUser.username || '');
    setAvatarUrl(profileUser.avatar_url || '');
  };
  const dirty = displayName.trim() !== (profileUser.display_name || profileUser.username || '') || avatarUrl !== (profileUser.avatar_url || '');
  const photoAlt = profileUser.display_name || profileUser.username || 'Your account';

  return (
    <WorkspaceShell user={profileUser} onLogout={onLogout} active="profile">
      <div className="m-page profile-page">
        <header className="account-page-head">
          <span className="account-page-head__eyebrow">WORKSPACE SETTINGS</span>
          <h1>My account</h1>
          <p>Manage your personal details, profile photo and preferences.</p>
        </header>

        {loading ? <div className="profile-page-loading">{t('common.loading')}</div> : (
          <div className="account-page-grid">
            <main className="account-page-main">
              <form className="account-card account-personal" onSubmit={saveAccount}>
                <div className="account-card__heading">
                  <div className="account-card__heading-icon"><UserRound size={18} /></div>
                  <div><h2>Personal information</h2><p>This is the name and photo shown across Morrow.</p></div>
                </div>

                <div className="account-photo-row">
                  <div className="account-photo" aria-label={`Profile photo for ${photoAlt}`}>
                    {avatarUrl ? <img src={avatarUrl} alt="" /> : <span>{initials(displayName || profileUser.username)}</span>}
                  </div>
                  <div className="account-photo__actions">
                    <strong>Profile photo</strong>
                    <span>Square JPG, PNG or WebP. We resize it automatically.</span>
                    <div>
                      <input ref={fileRef} className="account-photo__input" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhoto} />
                      <button type="button" className="account-button account-button--secondary" onClick={() => fileRef.current?.click()} disabled={saving}><Camera size={15} /> {saving ? 'Uploading…' : 'Change photo'}</button>
                      {avatarUrl && <button type="button" className="account-text-button" onClick={() => setAvatarUrl('')}>Remove</button>}
                    </div>
                  </div>
                </div>

                <div className="account-fields">
                  <label>Display name<input autoComplete="name" maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your name" /></label>
                  <label>Email address<input type="email" value={profileUser.email || ''} readOnly disabled /><small>Email is used to sign in and cannot be changed here.</small></label>
                </div>

                <div className="account-card__footer">
                  <span>{dirty ? 'You have unsaved changes.' : 'Your personal profile is saved to your Morrow account.'}</span>
                  <div>
                    {dirty && <button type="button" className="account-button account-button--secondary" onClick={cancelChanges} disabled={saving}><X size={15} /> Cancel</button>}
                    <button type="submit" className="account-button account-button--primary" disabled={!dirty || saving}>{saving ? 'Saving…' : <><Save size={15} /> Save changes</>}</button>
                  </div>
                </div>
              </form>

            </main>

            <aside className="account-page-aside">
              <section className="account-card account-summary">
                <span className="account-summary__eyebrow">ACCOUNT</span>
                <h2>{profileUser.display_name || profileUser.username || 'Your account'}</h2>
                <p>{profileUser.email || '—'}</p>
                <div className="account-summary__stats">
                  <div><span>Member since</span><strong>{memberSince(profileUser.created_at, language)}</strong></div>
                  <div><span>Plan</span><strong>{profileUser.is_unlimited ? 'Admin' : profileUser.plan || 'Free'}</strong></div>
                  <div><span>Credits</span><strong>{profileUser.is_unlimited ? 'Unlimited' : profileUser.free_tokens ?? 0}</strong></div>
                </div>
                <Link className="account-business-link" to="/business-profile">
                  <span className="account-business-link__icon"><Building2 size={17} /></span>
                  <span className="account-business-link__copy"><strong>Business Profile</strong><small>Business details and social accounts</small></span>
                  <ArrowUpRight size={16} />
                </Link>
              </section>

              <section className="account-card account-preferences">
                <div className="account-card__heading"><div><h2>Preferences</h2><p>Choose the language used in Morrow.</p></div></div>
                <label className="account-language">Interface language
                  <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                    {SUPPORTED_LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                  </select>
                </label>
              </section>

              <section className="account-card account-security">
                <div className="account-card__heading"><div className="account-card__heading-icon"><KeyRound size={18} /></div><div><h2>Account access</h2><p>Manage your sign-in and session.</p></div></div>
                <a className="account-setting-link" href="/forgot-password"><span><KeyRound size={16} /> Reset password</span><ChevronRight size={16} /></a>
                <button type="button" className="account-logout" onClick={onLogout}><LogOut size={16} /> Log out of Morrow</button>
              </section>
            </aside>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
