import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api, { extractApiError } from '../api/axios';
import WorkspaceShell from '../components/WorkspaceShell';
import BusinessProfile from '../components/BusinessProfile';
import { isLocalUiPreview } from '../auth';
import './BusinessProfilePage.css';

export default function BusinessProfilePage({ user, onLogout }) {
  const [profileUser, setProfileUser] = useState(user || {});
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([api.get('/auth/me'), api.get('/social/accounts')]).then(([userResult, accountsResult]) => {
      if (cancelled) return;
      if (userResult.status === 'fulfilled') setProfileUser((current) => ({ ...current, ...userResult.value.data }));
      else if (!isLocalUiPreview()) toast.error(extractApiError(userResult.reason, 'Could not load your business profile.'));
      if (accountsResult.status === 'fulfilled') setAccounts(Array.isArray(accountsResult.value.data) ? accountsResult.value.data : []);
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return (
    <WorkspaceShell user={profileUser} onLogout={onLogout} active="business-profile">
      <main className="m-page business-profile-page">
        {loading ? <div className="business-profile-loading" role="status">Loading Business Profile…</div> : (
          <BusinessProfile
            user={profileUser}
            accounts={accounts}
            onProfileSaved={(profile) => setProfileUser((current) => ({ ...current, profile }))}
            onAccountsChanged={setAccounts}
          />
        )}
      </main>
    </WorkspaceShell>
  );
}
