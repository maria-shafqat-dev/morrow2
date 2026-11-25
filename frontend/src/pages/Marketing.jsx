import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, Compass, Radio, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import WorkspaceShell from '../components/WorkspaceShell';
import MarketInsights from '../components/MarketInsights';
import { PageHeader } from '../components/ui';
import api from '../api/axios';
import './Marketing.css';

export default function Marketing({ user, onLogout }) {
  const [accounts, setAccounts] = useState([]);

  useEffect(() => {
    let alive = true;
    api.get('/social/accounts').then(({ data }) => {
      if (alive) setAccounts(Array.isArray(data) ? data : []);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const connectedCount = accounts.filter((account) => account.connected || account.status === 'connected' || account.is_connected).length;
  const profile = user?.profile || {};
  const socialReferenceCount = Object.values(profile.social_accounts || {}).filter(Boolean).length;

  return (
    <WorkspaceShell user={user} onLogout={onLogout} active="marketing">
      <main className="m-page marketing-page">
        <PageHeader
          eyebrow="GROW WITH INTENTION"
          title="Marketing workspace"
          subtitle="Turn your business context and current market signals into a practical plan you can act on."
          actions={<Link className="marketing-manage-link" to="/channels">Manage channels <ArrowUpRight size={16} /></Link>}
        />

        <section className="marketing-overview" aria-label="Marketing workspace overview">
          <article className="marketing-overview__brand">
            <div className="marketing-overview__icon"><Compass size={19} /></div>
            <div><span>BUSINESS CONTEXT</span><strong>{profile.business_name || profile.industry || 'Add your business details'}</strong><p>{profile.business_type || profile.industry || 'Your profile helps tailor each recommendation.'}</p></div>
            {!profile.business_name && !profile.industry && <Link to="/profile">Complete profile <ArrowUpRight size={14} /></Link>}
          </article>
          <article className="marketing-overview__signal">
            <div className="marketing-overview__icon"><Radio size={19} /></div>
            <div><span>CONNECTED CHANNELS</span><strong>{connectedCount} connected</strong><p>Channel availability only. Performance metrics are not currently synced.</p></div>
            <Link to="/channels">View channels <ArrowUpRight size={14} /></Link>
          </article>
          <article className="marketing-overview__note">
            <Sparkles size={18} /><p>{socialReferenceCount ? `${socialReferenceCount} public account reference${socialReferenceCount === 1 ? '' : 's'} from your business profile will guide account-specific public search. ` : 'Add your public profile URLs or account names in Business Profile to guide account-specific public search. '}{' '}Plans also use live web results, with sources shown on trend cards.</p><Link to="/business-profile">{socialReferenceCount ? 'Edit references' : 'Add account references'} <ArrowUpRight size={14} /></Link>
          </article>
        </section>

        <section className="marketing-analytics" aria-labelledby="marketing-analytics-title">
          <div className="marketing-analytics__icon"><Activity size={19} /></div>
          <div><h2 id="marketing-analytics-title">Performance analytics</h2><p>Public account links help Morrow look for your visible posts and tailor the plan. They do not grant access to private account data or performance metrics such as reach, clicks, and engagement. Those metrics require approved platform analytics permissions and are not currently connected.</p></div>
          <Link to="/channels">Review connections <ArrowUpRight size={15} /></Link>
        </section>

        <MarketInsights user={user} />
      </main>
    </WorkspaceShell>
  );
}
