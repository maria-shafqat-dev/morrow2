import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BarChart3, ExternalLink, Globe2, Lightbulb, Rocket, Search, Target, Trophy } from 'lucide-react';
import api from '../api/axios';
import { useLanguage } from '../i18n/LanguageContext';
import { useDraft } from '../draft/DraftContext';
import { PlatformIcon } from './ui/PlatformTile';

const PREMIUM_BTN = 'tech-action-btn transition-all duration-200 ease-out';

const PLATFORM_META = {
  linkedin: { badge: 'badge-linkedin', label: 'LinkedIn' },
  instagram: { badge: 'badge-instagram', label: 'Instagram' },
  facebook: { badge: 'badge-facebook', label: 'Facebook' },
};

function MarketInsights({ user }) {
  const { t, language } = useLanguage();
  const { draft, setDraft } = useDraft();
  const [activePlatform, setActivePlatform] = useState('facebook');

  useEffect(() => {
    let alive = true;
    Promise.allSettled([api.get('/image-studio/brand-profile')]).then(([brandResult]) => {
      if (!alive) return;
      const saved = draft.brandProfile || {};
      const account = user?.profile || {};
      const brand = brandResult.status === 'fulfilled' ? brandResult.value.data : {};
      const nextProfile = {
        ...saved,
        niche: saved.niche || account.industry || account.business_type || '',
        audience: saved.audience || '',
        businessType: saved.businessType || account.business_type || '',
        offerings: saved.offerings || account.bio || '',
        location: saved.location || account.location || '',
        socialAccounts: saved.socialAccounts || account.social_accounts || {},
      };
      setDraft({ brandProfile: nextProfile, brandVoice: draft.brandVoice || brand.brand_voice || '' });
    });
    return () => { alive = false; };
  }, []);

  const profile = draft.brandProfile || {};
  const setProfile = (key) => (e) => setDraft({ brandProfile: { ...profile, [key]: e.target.value } });

  const togglePlatform = (p) => {
    const current = draft.marketingPlatforms || ['facebook', 'linkedin', 'instagram'];
    setDraft({
      marketingPlatforms: current.includes(p)
        ? current.filter((x) => x !== p)
        : [...current, p],
    });
  };

  const runScan = async () => {
    if (!(profile.niche || '').trim()) {
      toast.error(t('market.pleaseNiche'));
      return;
    }
    setDraft({ marketLoading: true, marketError: null, marketData: null });
    try {
      const formData = new FormData();
      formData.append('brand_niche', (profile.niche || '').trim());
      formData.append('target_audience', (profile.audience || '').trim());
      formData.append('business_type', (profile.businessType || '').trim());
      formData.append('core_offerings', (profile.offerings || '').trim());
      formData.append('location', (profile.location || '').trim());
      formData.append('social_accounts', JSON.stringify(profile.socialAccounts || {}));
      formData.append('topic', (draft.marketQuery || '').trim());
      formData.append('platforms', JSON.stringify(draft.marketingPlatforms || ['facebook', 'linkedin', 'instagram']));
      formData.append('brand_voice', (draft.brandVoice || '').trim());
      formData.append('marketing_goal', draft.marketingGoal || 'brand_awareness');
      formData.append('plan_weeks', String(draft.marketingWeeks || 4));
      formData.append('language', language || 'en');
      const { data } = await api.post('/market/competitor-insights', formData, { timeout: 300000 });
      setDraft({ marketData: data });
      toast.success(t('market.scanDone'));
    } catch (err) {
      const detail = err?.response?.data?.detail || err.message || t('market.scanFailed');
      setDraft({ marketError: typeof detail === 'string' ? detail : t('market.scanFailed') });
      toast.error(typeof detail === 'string' ? detail : t('market.scanFailed'));
    } finally {
      setDraft({ marketLoading: false });
    }
  };

  const selectedPlatforms = draft.marketingPlatforms || ['facebook', 'linkedin', 'instagram'];
  const leaders = Array.isArray(draft.marketData?.market_leaders) ? draft.marketData.market_leaders : [];
  const positioning = Array.isArray(draft.marketData?.positioning_advice) ? draft.marketData.positioning_advice : [];
  const tactics = draft.marketData?.platform_tactics || {};
  const quickWins = Array.isArray(draft.marketData?.quick_wins) ? draft.marketData.quick_wins : [];

  return (
    <section className="market-panel">
      <div className="market-head">
        <div className="market-head-title">
          <span className="market-head-icon"><BarChart3 size={22} /></span>
          <div>
            <h4>Market research &amp; plan</h4>
            <p>Shape a practical plan around your business, brand voice and current market signals.</p>
          </div>
        </div>
        <span className="market-head-chip"><Globe2 size={14} /> Live market</span>
      </div>

      <div className="market-form">
        <div className="market-grid">
          <div className="form-group market-field market-field-wide">
            <label>{t('market.niche')}</label>
            <input value={profile.niche || ''} onChange={setProfile('niche')} placeholder="e.g. Organic skincare for sensitive skin" />
          </div>
          <div className="form-group market-field">
            <label>Brand voice</label>
            <input value={draft.brandVoice || ''} onChange={(e) => setDraft({ brandVoice: e.target.value })} placeholder="e.g. Warm, clear and evidence-led" />
          </div>
          <div className="form-group market-field">
            <label>Marketing objective</label>
            <select value={draft.marketingGoal || 'brand_awareness'} onChange={(e) => setDraft({ marketingGoal: e.target.value })}>
              <option value="brand_awareness">Build brand awareness</option>
              <option value="engagement">Grow engagement</option>
              <option value="leads">Generate leads</option>
              <option value="sales">Drive sales</option>
              <option value="community">Build a community</option>
            </select>
          </div>
          <div className="form-group market-field">
            <label>Plan length</label>
            <select value={draft.marketingWeeks || 4} onChange={(e) => setDraft({ marketingWeeks: Number(e.target.value) })}>
              <option value={4}>4 weeks</option><option value={8}>8 weeks</option><option value={12}>12 weeks</option>
            </select>
          </div>
          <div className="form-group market-field">
            <label>{t('market.audience')}</label>
            <input value={profile.audience || ''} onChange={setProfile('audience')} placeholder="e.g. Women 25-40, clean beauty buyers" />
          </div>
          <div className="form-group market-field">
            <label>{t('market.businessType')}</label>
            <input value={profile.businessType || ''} onChange={setProfile('businessType')} placeholder="e.g. DTC e-commerce brand" />
          </div>
          <div className="form-group market-field">
            <label>{t('market.offerings')}</label>
            <input value={profile.offerings || ''} onChange={setProfile('offerings')} placeholder="e.g. Serums, moisturizers, 900+ reviews" />
          </div>
          <div className="form-group market-field">
            <label>{t('market.location')}</label>
            <input value={profile.location || ''} onChange={setProfile('location')} placeholder={t('market.locationPlaceholder')} />
          </div>
          <div className="form-group market-field market-field-wide">
            <label>{t('market.topicOptional')}</label>
            <input value={draft.marketQuery || ''} onChange={(e) => setDraft({ marketQuery: e.target.value })} placeholder={t('market.topicPlaceholder')} />
          </div>
        </div>

        <div className="market-controls">
          <div className="market-platform-block">
            <label>{t('market.platformsLabel')}</label>
            <div className="market-platform-row">
              {['facebook', 'linkedin', 'instagram'].map((p) => (
                <button key={p} type="button" className={`market-platform-pill ${selectedPlatforms.includes(p) ? 'active' : ''}`} onClick={() => togglePlatform(p)}>
                  <PlatformIcon platform={p} className={`market-platform-icon is-${p}`} />
                  <span>{PLATFORM_META[p].label}</span>
                </button>
              ))}
            </div>
          </div>
          <button className={`btn ${PREMIUM_BTN}`} onClick={runScan} disabled={draft.marketLoading}>
            {draft.marketLoading ? <><span className="spinner-sm" /> {t('market.scanning')}</> : <><Search size={16} /> {t('market.scanBtn')}</>}
          </button>
        </div>
      </div>

      {draft.marketError && <div className="competitor-error market-error">{draft.marketError}</div>}

      {draft.marketData && (
        <div className="strategy-results market-results">
          <div className="strategy-providers market-scan-meta">
            <span className="live-chip">{t('market.liveChip')}</span>
            <span>{t('market.scannedFor', {
              search: draft.marketData.providers?.search || 'Tavily',
              model: draft.marketData.providers?.analysis?.model || 'Gemini',
              count: draft.marketData.search_meta?.total_raw_results || 0,
            })}</span>
            {(draft.marketData.search_meta?.public_account_results || 0) > 0 && <span>{draft.marketData.search_meta.public_account_results} public result(s) matched your account references</span>}
          </div>

          {draft.marketData.marketing_plan && <MarketingPlan plan={draft.marketData.marketing_plan} trends={draft.marketData.trend_signals || []} />}

          {draft.marketData.market_overview && (
            <div className="market-overview">
              <strong>{t('market.marketOverview')}</strong>
              <p>{draft.marketData.market_overview}</p>
            </div>
          )}

          {leaders.length > 0 && (
            <section className="strategy-section market-result-section">
              <div className="strategy-section-head">
                <span className="strategy-section-icon"><Trophy size={18} /></span>
                <div>
                  <h5>{t('market.leaders')}</h5>
                  <p>{t('market.leadersSub')}</p>
                </div>
              </div>
              <div className="market-leader-list">
                {leaders.map((c, i) => (
                  <div className="market-leader-card" key={i}>
                    <div className="market-leader-top">
                      <strong>{c.name || t('market.unknownLeader')}</strong>
                      <span className={`platform-badge ${PLATFORM_META[c.platform]?.badge || 'badge-facebook'}`}>
                        <PlatformIcon platform={c.platform} />
                        {PLATFORM_META[c.platform]?.label || c.platform}
                      </span>
                    </div>
                    {c.positioning && <p className="market-leader-row"><b>{t('market.positioning')}:</b> {c.positioning}</p>}
                    {c.winning_move && <p className="market-leader-row good"><b>{t('market.winning')}:</b> {c.winning_move}</p>}
                    {c.gap && <p className="market-leader-row warn"><b>{t('market.gap')}:</b> {c.gap}</p>}
                    {c.link && (
                      <a href={c.link} target="_blank" rel="noreferrer" className="market-leader-link">
                        {t('market.openSource')} <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {positioning.length > 0 && (
            <section className="strategy-section market-result-section">
              <div className="strategy-section-head">
                <span className="strategy-section-icon"><Target size={18} /></span>
                <div>
                  <h5>{t('market.positioningTitle')}</h5>
                  <p>{t('market.positioningSub')}</p>
                </div>
              </div>
              <ul className="analysis-list market-text-list">
                {positioning.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </section>
          )}

          <section className="strategy-section market-result-section">
            <div className="strategy-section-head">
              <span className="strategy-section-icon"><Rocket size={18} /></span>
              <div>
                <h5>{t('market.tactics')}</h5>
                <p>{t('market.tacticsSub')}</p>
              </div>
            </div>
            <div className="tactics-tabs market-tabs">
              {['facebook', 'instagram', 'linkedin'].map((p) => (
                <button key={p} className={`tactics-tab ${activePlatform === p ? 'active' : ''}`} onClick={() => setActivePlatform(p)}>
                  <PlatformIcon platform={p} className={`market-platform-icon is-${p}`} />
                  {PLATFORM_META[p].label}
                </button>
              ))}
            </div>
            <ul className="analysis-list market-text-list">
              {(tactics[activePlatform] || []).length === 0
                ? <li className="analysis-empty">{t('market.noTactics')}</li>
                : (tactics[activePlatform] || []).map((s, i) => <li key={i}>{s}</li>)}
            </ul>
          </section>

          {quickWins.length > 0 && (
            <section className="strategy-section market-result-section">
              <div className="strategy-section-head">
                <span className="strategy-section-icon"><Lightbulb size={18} /></span>
                <div>
                  <h5>{t('market.quickWins')}</h5>
                  <p>{t('market.quickWinsSub')}</p>
                </div>
              </div>
              <div className="bonus-list market-quick-list">
                {quickWins.map((w, i) => (
                  <div className="bonus-item" key={i}>
                    <span className="market-step">{i + 1}</span>
                    <div className="bonus-win">{w}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </section>
  );
}

function MarketingPlan({ plan, trends }) {
  const pillars = Array.isArray(plan.content_pillars) ? plan.content_pillars : [];
  const weeks = Array.isArray(plan.weekly_plan) ? plan.weekly_plan : [];
  return (
    <section className="marketing-plan-result">
      <div className="marketing-plan-result__intro"><span>YOUR PLAN</span><h3>{plan.summary || 'A focused plan for your next campaign'}</h3></div>
      {pillars.length > 0 && <div className="marketing-plan-result__pillars"><h4>Content pillars</h4><div>{pillars.map((item, index) => <span key={index}>{item}</span>)}</div></div>}
      {weeks.length > 0 && <div className="marketing-plan-result__weeks"><h4>Weekly roadmap</h4>{weeks.map((week, index) => <article key={index}><div><span>{week.week || `Week ${index + 1}`}</span><b>{week.focus}</b></div><ul>{(week.actions || []).map((action, i) => <li key={i}>{action}</li>)}</ul>{week.success_metric && <p>Measure: {week.success_metric}</p>}</article>)}</div>}
      {trends.length > 0 && <div className="marketing-plan-result__trends"><h4>Current signals</h4>{trends.map((trend, index) => <article key={index}><b>{trend.signal}</b><p>{trend.evidence}</p>{trend.action && <p><strong>Use it:</strong> {trend.action}</p>}{trend.source_url && <a href={trend.source_url} target="_blank" rel="noreferrer">Source{trend.published_date ? ` · ${trend.published_date}` : ''} <ExternalLink size={13} /></a>}</article>)}</div>}
    </section>
  );
}

export default MarketInsights;
