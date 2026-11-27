import { Activity, ArrowUpRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import WorkspaceShell from '../components/WorkspaceShell';
import MarketInsights from '../components/MarketInsights';
import { PageHeader } from '../components/ui';
import './Marketing.css';

export default function Marketing({ user, onLogout }) {
  const profile = user?.profile || {};
  const businessName = profile.business_name || profile.industry;
  const socialReferenceCount = Object.values(profile.social_accounts || {}).filter(Boolean).length;

  return (
    <WorkspaceShell user={user} onLogout={onLogout} active="marketing">
      <main className="m-page marketing-page">
        <PageHeader
          eyebrow="GROW WITH INTENTION"
          title={businessName || 'Marketing workspace'}
          subtitle={<>Marketing workspace · Turn your business context and current market signals into a practical plan you can act on.</>}
          actions={<Link className="marketing-manage-link" to="/business-profile">Edit business profile <ArrowUpRight size={16} /></Link>}
        />

        <section className="marketing-overview" aria-label="Marketing workspace overview">
          <article className="marketing-overview__note">
            <Sparkles size={18} /><p>{socialReferenceCount ? `${socialReferenceCount} public account reference${socialReferenceCount === 1 ? '' : 's'} from your business profile will guide account-specific public search. ` : 'Add your public profile URLs or account names in Business Profile to guide account-specific public search. '}{' '}Plans also use live web results, with sources shown on trend cards.</p><Link to="/business-profile">{socialReferenceCount ? 'Edit references' : 'Add account references'} <ArrowUpRight size={14} /></Link>
          </article>
        </section>

        <details className="marketing-analytics">
          <summary className="marketing-analytics__summary">
            <span className="marketing-analytics__icon"><Activity size={19} /></span>
            <span className="marketing-analytics__copy"><strong>About market signals</strong><small>How public profile links and live research shape your recommendations</small></span>
            <span className="marketing-analytics__toggle">Details <ArrowUpRight size={15} /></span>
          </summary>
          <div className="marketing-analytics__body">
            <p>Public profile links help Morrow find visible posts and tailor recommendations. They do not provide private analytics such as reach, clicks, or engagement. Recommendations also use live web research, with sources shown alongside trend signals.</p>
            <Link to="/business-profile">Manage profile links <ArrowUpRight size={15} /></Link>
          </div>
        </details>

        <MarketInsights user={user} />
      </main>
    </WorkspaceShell>
  );
}
