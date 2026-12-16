import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, Bot, CalendarClock, CalendarDays, ChevronRight,
  FileText, Film, Link2, MessageSquareReply, PenLine, Users,
  Image as ImageIcon, LineChart, Sparkles, TrendingUp, WandSparkles, Megaphone, Check, RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { extractApiError } from '../api/axios';
import { useLanguage } from '../i18n/LanguageContext';
import { isLocalUiPreview } from '../auth';
import GuideBot from '../components/GuideBot';
import WorkspaceShell from '../components/WorkspaceShell';
import {
  Badge, Button, Card, CardHeader, EmptyState, PlatformTile,
  Skeleton, platformLabel,
} from '../components/ui';
import { PlatformIcon } from '../components/ui/PlatformTile';
import { formatLocal, isSameLocalDay, parseUtc, startOfWeek, timeAgo } from '../utils/time';
import campaignImage1 from '../assets/campaignimg-1.png';
import campaignImage2 from '../assets/campaignimg-2.png';
import campaignImage3 from '../assets/campaignimg-3.png';
import campaignImage4 from '../assets/campaignimg-4.png';
import './Dashboard.css';
import { currentTokenState } from '../api/tokens';

const CAMPAIGN_SLIDES = [
  { src: campaignImage1, alt: 'Perfume campaign: a bottle resting on driftwood' },
  { src: campaignImage2, alt: 'Fashion campaign: a model carrying a leather bag by a lake at dusk' },
  { src: campaignImage3, alt: 'Smartwatch campaign: a watch held up in two hands' },
  { src: campaignImage4, alt: 'Watch campaign: a dive watch lit by a beam of light' },
];

function CampaignSlideshow() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setActive((index) => (index + 1) % CAMPAIGN_SLIDES.length), 5500);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="dash-slideshow" role="group" aria-roledescription="carousel" aria-label="Campaign examples">
      <div className="dash-slideshow__slides">
        {CAMPAIGN_SLIDES.map((slide, index) => (
          <img key={slide.src} className={`dash-slideshow__slide dash-slideshow__slide--${index + 1} ${index === active ? 'is-active' : ''}`} src={slide.src} alt="" aria-hidden="true" decoding="async" />
        ))}
      </div>
      <div className="dash-slideshow__controls" aria-label="Campaign images">
        {CAMPAIGN_SLIDES.map((slide, index) => (
          <button key={slide.src} type="button" className="dash-slideshow__dot" aria-label={`Show campaign image ${index + 1}`} aria-current={active === index ? 'true' : undefined} onClick={() => setActive(index)} />
        ))}
      </div>
    </div>
  );
}

const POST_STATUS = {
  pending: { tone: 'pending', key: 'dashboard.scheduledStatus', fallback: 'Scheduled' },
  approved: { tone: 'approved', key: 'dashboard.statusApproved', fallback: 'Approved' },
  published: { tone: 'published', key: 'dashboard.statusPublished', fallback: 'Published' },
  draft: { tone: 'draft', key: 'dashboard.statusDrafts', fallback: 'Drafts' },
  failed: { tone: 'danger', key: 'dashboard.statusFailed', fallback: 'Failed' },
};
const FILTERS = ['all', 'pending', 'failed', 'approved', 'published', 'draft'];

const ACTIVITY_TYPES = {
  content_generation: { icon: Sparkles, key: 'dashboard.generatedContent' },
  image_generation: { icon: ImageIcon, key: 'dashboard.imageProject' },
  scheduled_post: { icon: CalendarClock, key: 'dashboard.scheduledPost' },
  competitive_analysis: { icon: LineChart, key: 'dashboard.typeAnalysis' },
  market_insights: { icon: TrendingUp, key: 'dashboard.typeInsights' },
  auto_reply: { icon: Bot, key: 'dashboard.typeAutoReply' },
};

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function marketingAdvice(profile, posts, upcoming, failedCount) {
  const hasBusiness = Boolean(profile?.business_name?.trim());
  const niche = profile?.industry?.trim() || profile?.business_type?.trim();
  const published = posts.filter((post) => post.status === 'published').length;

  if (!hasBusiness) return 'Add your business details in Business Profile to get advice tailored to your brand and audience.';
  if (failedCount > 0) return `Review ${plural(failedCount, 'failed post', 'failed posts')} before planning more content, so your publishing cadence stays reliable.`;
  if (published === 0) {
    return `${niche ? `For ${niche}, ` : ''}publish a few varied posts first, then use the response patterns to learn which topics your audience values.`;
  }
  if (upcoming.length >= 3) {
    return 'Your queue is well stocked. Keep a mix of helpful and promotional posts, then compare audience response before adding more.';
  }
  if (upcoming.length === 0) {
    return `You have ${plural(published, 'published post', 'published posts')} and none queued. Schedule a steady next post, then compare its response with your recent content.`;
  }
  return `Keep your current posting rhythm and review responses to your ${plural(published, 'published post', 'published posts')} before choosing the next topic.`;
}

function ListSkeleton({ rows = 3 }) {
  return (
    <div className="dash-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div className="dash-skeleton__row" key={i}>
          <Skeleton width={44} height={44} />
          <div className="dash-skeleton__lines">
            <Skeleton width="55%" />
            <Skeleton width="85%" height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

function DashboardHero({ greeting, lead, connectedCount }) {
  return (
    <section className="dash-hero" aria-labelledby="dash-hero-title">
      <CampaignSlideshow />
      <div className="dash-hero__copy">
        <p className="dash-hero__eyebrow">{greeting}</p>
        <h1 id="dash-hero-title" className="dash-hero__title">Your workspace, at a glance</h1>
        <div className="dash-hero__advice">
          <span>MARKETING ADVICE</span>
          <p className="dash-hero__lead">{lead}</p>
        </div>
        <div className="dash-hero__actions">
          <Button as={Link} to="/create" icon={PenLine} className="dash-hero__cta morrow-yellow-action">Create post</Button>
          {connectedCount === 0 ? (
            <Link to="/channels" className="dash-hero__link">Connect a channel <ArrowUpRight size={16} aria-hidden="true" /></Link>
          ) : (
            <Link to="/calendar" className="dash-hero__link">Open planner <ArrowUpRight size={16} aria-hidden="true" /></Link>
          )}
        </div>
      </div>
    </section>
  );
}

function QuickActions() {
  const actions = [
    { title: 'Generate Branded Image', text: 'Create on-brand visuals with AI.', to: '/image-studio', icon: ImageIcon },
    { title: 'Write AI Caption', text: 'Turn an idea into a polished post.', to: '/create', icon: WandSparkles },
    { title: 'Launch Campaign', text: 'Plan a coordinated content push.', to: '/campaigns', icon: Megaphone },
  ];
  return <section className="dash-actions" aria-labelledby="dash-actions-title"><div className="dash-section-heading"><div><span className="dash-kicker">START CREATING</span><h2 id="dash-actions-title">Quick actions</h2></div></div><div className="dash-tools__grid">{actions.map(({ title, text, to, icon: Icon }) => <Link className="dash-tool" to={to} key={title}><span className="dash-tool__icon"><Icon size={19}/></span><span className="dash-tool__copy"><strong>{title}</strong><small>{text}</small></span><ArrowUpRight className="dash-tool__arrow" size={17}/></Link>)}</div></section>;
}

function DashboardStats({ posts, accounts, loading, me }) {
  const [bursts, setBursts] = useState({});
  const burstTimers = useMemo(() => new Map(), []);
  const upcomingCount = posts.filter((p) => p.status !== 'published' && (parseUtc(p.scheduled_at) || 0) >= new Date()).length;
  const month = new Date();
  const publishedCount = posts.filter((p) => { const d = parseUtc(p.scheduled_at); return p.status === 'published' && d && d.getMonth() === month.getMonth() && d.getFullYear() === month.getFullYear(); }).length;
  const tokenState = currentTokenState();
  const credits = me?.is_unlimited ? 'Unlimited' : (me?.free_tokens ?? tokenState.tokens);
  const stats = [
    { label: 'Scheduled posts', value: upcomingCount, hint: 'View calendar', icon: CalendarDays, to: '/calendar' },
    { label: 'Published this month', value: publishedCount, hint: 'Your monthly progress', icon: TrendingUp },
    { label: 'AI credits remaining', value: credits, hint: 'Available for generations', icon: Sparkles, meter: !me?.is_unlimited && Number(credits) >= 0 ? Math.min(100, Number(credits) / 50 * 100) : null },
    { label: 'Connected channels', value: `${accounts.filter((a) => a.connected).length} of ${accounts.length || 4}`, hint: 'Manage channels', icon: Users, to: '/channels' },
  ];
  const handleTilt = (event) => {
    const card = event.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    card.style.setProperty('--tilt-x', `${(0.5 - y) * 8}deg`);
    card.style.setProperty('--tilt-y', `${(x - 0.5) * 9}deg`);
    card.style.setProperty('--shine-x', `${x * 100}%`);
    card.style.setProperty('--shine-y', `${y * 100}%`);
  };
  const resetTilt = (event) => { event.currentTarget.style.setProperty('--tilt-x', '0deg'); event.currentTarget.style.setProperty('--tilt-y', '0deg'); };
  const clickBurst = (event, index) => {
    const card = event.currentTarget.closest('.dash-stat');
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--burst-x', `${event.clientX - rect.left}px`);
    card.style.setProperty('--burst-y', `${event.clientY - rect.top}px`);
    setBursts((current) => ({ ...current, [index]: true }));
    window.clearTimeout(burstTimers.get(index));
    burstTimers.set(index, window.setTimeout(() => setBursts((current) => ({ ...current, [index]: false })), 650));
  };
  return <section className="dash-stats" aria-label="Workspace summary">{stats.map(({ label, value, hint, icon: Icon, to, meter }, index) => <article className={`dash-stat dash-stat--${index + 1} ${bursts[index] ? 'is-bursting' : ''}`} key={label} onMouseMove={handleTilt} onMouseLeave={resetTilt} onClick={(event) => clickBurst(event, index)}><span className="dash-stat__decor" aria-hidden="true"/><span className="dash-stat__icon"><Icon size={20}/><i className="dash-stat__spark"/></span><span className="dash-stat__label">{label}</span><strong className={index === 2 ? 'dash-stat__value--credits' : ''}>{loading ? '—' : value}</strong>{meter !== null && meter !== undefined && <span className="dash-stat__meter"><i style={{ width: `${meter}%` }}/></span>}{to ? <Link to={to} onClick={(event) => { event.stopPropagation(); clickBurst(event, index); }}>{hint}<ArrowUpRight size={13}/></Link> : <small>{hint}</small>}<span className="dash-stat__ripple" key={`ripple-${bursts[index]}`} aria-hidden="true"/>{bursts[index] && <span className="dash-stat__confetti" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--particle': i, '--dx': `${(i - 3.5) * 13}px`, '--dy': `${-28 - (i % 3) * 9}px` }}/>)}</span>}</article>)}</section>;
}

function ConnectedAnalytics() {
  const [period, setPeriod] = useState('weekly');
  const [platform, setPlatform] = useState('All Accounts');
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requestKey, setRequestKey] = useState(0);
  const refreshNext = useRef(false);
  const [activeSlice, setActiveSlice] = useState(null);
  const [activeBar, setActiveBar] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const refresh = refreshNext.current;
    refreshNext.current = false;
    setLoading(true);
    setError('');
    api.get('/analytics', {
      params: {
        platform: platform === 'All Accounts' ? 'all' : platform.toLowerCase(),
        period,
        ...(refresh ? { refresh: true } : {}),
      },
      timeout: 30000,
    }).then(({ data }) => {
      if (!cancelled) setAnalytics(data);
    }).catch((err) => {
      if (!cancelled) {
        setAnalytics(null);
        setError(extractApiError(err, 'Could not load social analytics.'));
      }
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [period, platform, requestKey]);

  const refreshAnalytics = () => {
    refreshNext.current = true;
    setRequestKey((key) => key + 1);
  };
  const monthly = period === 'monthly';
  const data = analytics?.chart_data || [];
  const max = Math.max(1, ...data.flatMap((d) => [d.followers, d.likes, d.comments].map(Number)));
  const engaged = analytics?.interacted_people || 0;
  const passive = analytics?.non_interacted_people || 0;
  const totalReach = engaged + passive;
  const engagedPercent = totalReach ? Math.round(engaged / totalReach * 100) : 0;
  const circumference = 295.3;
  const engagedArc = circumference * engagedPercent / 100;
  const passiveArc = circumference - engagedArc;
  const fmt = (value) => Number(value || 0).toLocaleString();
  const fmtPercent = (value) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const emptyLabel = loading ? 'Loading live analytics…' : 'No analytics available for this selection.';
  return <section className="dash-analytics" aria-labelledby="dash-analytics-title">
    <div className="dash-analytics__header"><div><span className="dash-kicker">ACCOUNT PERFORMANCE</span><h2 id="dash-analytics-title">Connected Accounts Analytics</h2><p>{analytics?.note || 'Live metrics from your connected social accounts'}</p></div>
      <div className="dash-analytics__controls"><div className="dash-analytics__period" role="group" aria-label="Analytics timeframe">{['weekly', 'monthly'].map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>{p === 'weekly' ? 'Weekly' : 'Monthly'}</button>)}</div>
      <select aria-label="Filter analytics by platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>{['All Accounts', 'Facebook', 'Instagram', 'LinkedIn'].map((p) => <option key={p}>{p}</option>)}</select>
      <button className="dash-analytics__refresh" type="button" onClick={refreshAnalytics} disabled={loading}><RefreshCw size={14} className={loading ? 'is-spinning' : ''} aria-hidden="true"/>{loading ? 'Refreshing' : 'Refresh'}</button></div>
    </div>
    {error && <p className="dash-analytics__error" role="alert">{error}</p>}
    <div className="dash-analytics__metrics">{[
      ['Followers gained', analytics ? `+${fmt(analytics.followers_gained)}` : '—', `${fmtPercent(analytics?.growth_percentage)}% growth`, 'mint'],
      ['Total likes', analytics ? fmt(analytics.total_likes) : '—', 'Across posts', 'cyan'],
      ['Comments & replies', analytics ? fmt(analytics.total_comments) : '—', 'Community activity', 'violet'],
      ['Overall page growth', analytics ? `${fmtPercent(analytics.growth_percentage)}%` : '—', 'Based on follower change', 'amber'],
    ].map(([label, value, note, tone]) => <article className={`dash-analytics__metric is-${tone}`} key={label}><small>{label}</small><strong>{loading ? '…' : value}</strong><span>{loading ? 'Loading live data' : note}</span></article>)}</div>
    <div className="dash-analytics__visuals"><article className="dash-chart-card"><h3>Audience interaction</h3><p>Engagement compared with passive reach</p><div className="dash-donut-row"><div className={`dash-donut ${activeSlice ? `is-${activeSlice}` : ''}`} role="img" aria-label={`Audience interaction: ${engagedPercent} percent engaged, ${100 - engagedPercent} percent passive`}><svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="engaged-gradient"><stop stopColor="#22d3ee"/><stop offset="1" stopColor="#10b981"/></linearGradient><linearGradient id="passive-gradient"><stop stopColor="#818cf8"/><stop offset="1" stopColor="#a78bfa"/></linearGradient></defs><circle className="donut-track" cx="60" cy="60" r="47"/><circle className="donut-slice donut-slice--engaged" cx="60" cy="60" r="47" style={{ strokeDasharray: `${engagedArc} ${circumference}`, strokeDashoffset: 0 }} onMouseEnter={() => setActiveSlice('engaged')} onMouseLeave={() => setActiveSlice(null)} onFocus={() => setActiveSlice('engaged')} onBlur={() => setActiveSlice(null)}/><circle className="donut-slice donut-slice--passive" cx="60" cy="60" r="47" style={{ strokeDasharray: `${passiveArc} ${circumference}`, strokeDashoffset: -(engagedArc + 4) }} onMouseEnter={() => setActiveSlice('passive')} onMouseLeave={() => setActiveSlice(null)} onFocus={() => setActiveSlice('passive')} onBlur={() => setActiveSlice(null)}/></svg><div className="dash-donut__center"><strong>{loading ? '—' : `${engagedPercent}%`}</strong><small>interacted</small></div></div><ul className="dash-donut-legend"><li className={activeSlice === 'engaged' ? 'is-active' : ''} onMouseEnter={() => setActiveSlice('engaged')} onMouseLeave={() => setActiveSlice(null)}><i className="engaged"/><span><b>People who interacted</b><small>{fmt(engaged)} people · {engagedPercent}%</small></span></li><li className={activeSlice === 'passive' ? 'is-active' : ''} onMouseEnter={() => setActiveSlice('passive')} onMouseLeave={() => setActiveSlice(null)}><i className="passive"/><span><b>People who did not</b><small>{fmt(passive)} people · {100 - engagedPercent}%</small></span></li></ul></div>{activeSlice && <div className="dash-chart-tooltip" role="status"><strong>{activeSlice === 'engaged' ? `Active Engagement (${engagedPercent}%)` : `Passive Reach (${100 - engagedPercent}%)`}</strong><span>{activeSlice === 'engaged' ? `${fmt(engaged)} people interacted with your content.` : `${fmt(passive)} people were reached without interacting.`}</span></div>}</article>
      <article className="dash-chart-card dash-chart-card--bars"><h3>Engagement over time</h3><p>{platform} · {monthly ? 'monthly' : 'weekly'} performance</p><div className="dash-chart-legend"><span><i className="followers"/>Followers</span><span><i className="likes"/>Likes</span><span><i className="comments"/>Comments</span></div>{data.length ? <div className={`dash-bars ${monthly ? 'is-monthly' : ''}`} role="img" aria-label={`Live followers, likes, and comments chart for ${period} timeframe`}><div className="dash-bars__axis"><span>{fmt(max)}</span><span>{fmt(Math.round(max*.66))}</span><span>{fmt(Math.round(max*.33))}</span><span>0</span></div>{data.map((d, i) => <div className={`dash-bars__group ${activeBar === i ? 'is-active' : ''}`} key={d.label} onMouseEnter={() => setActiveBar(i)} onMouseLeave={() => setActiveBar(null)} onFocus={() => setActiveBar(i)} onBlur={() => setActiveBar(null)} tabIndex="0" aria-label={`${d.label}: ${d.followers} followers, ${d.likes} likes, ${d.comments} comments`}><div className="dash-bars__set"><i className="followers" style={{ height: `${Math.max(8, d.followers / max * 100)}%` }}/><i className="likes" style={{ height: `${Math.max(8, d.likes / max * 100)}%` }}/><i className="comments" style={{ height: `${Math.max(8, d.comments / max * 100)}%` }}/></div><small>{d.label}</small>{activeBar === i && <div className="dash-bars__tooltip"><b>{d.label} performance</b><span>Followers <strong>+{fmt(d.followers)}</strong></span><span>Likes <strong>{fmt(d.likes)}</strong></span><span>Comments <strong>{fmt(d.comments)}</strong></span></div>}</div>)}</div> : <p className="dash-analytics__empty" role="status">{emptyLabel}</p>}</article></div>
  </section>;
}

function PostThumb({ post }) {
  const [broken, setBroken] = useState(false);
  if (post.media_url && post.media_type !== 'video' && !broken) {
    return <img className="dash-thumb" src={post.media_url} alt="" loading="lazy" onError={() => setBroken(true)} />;
  }
  const Icon = post.media_type === 'video' ? Film : FileText;
  return <span className="dash-thumb dash-thumb--icon" aria-hidden="true"><Icon size={20} /></span>;
}

function PostRow({ post }) {
  const { t, language } = useLanguage();
  const [firstLine, ...rest] = (post.content || '').trim().split('\n');
  const caption = rest.join(' ').trim();
  const status = POST_STATUS[post.status] || POST_STATUS.pending;
  const slot = formatLocal(post.scheduled_at, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, language);
  return (
    <li className="dash-post">
      <PostThumb post={post} />
      <div className="dash-post__body">
        <div className="dash-post__top">
          <p className="dash-post__title">{firstLine || t('dashboard.scheduledPost')}</p>
          <Badge tone={status.tone}>{t(status.key) !== status.key ? t(status.key) : status.fallback}</Badge>
        </div>
        {caption && <p className="dash-post__caption">{caption}</p>}
        <div className="dash-post__meta">
          <span className="dash-post__platforms">
            {(post.platforms || []).map((platform) => <PlatformTile key={platform} platform={platform} size="sm" />)}
          </span>
          <time className="dash-post__slot" dateTime={post.scheduled_at}>
            {slot}
          </time>
        </div>
      </div>
    </li>
  );
}

function UpcomingCard({ posts, allPosts, loading }) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState('all');
  const label = (key) => {
    if (key === 'all') return t('dashboard.filterAll') !== 'dashboard.filterAll' ? t('dashboard.filterAll') : 'All';
    const s = POST_STATUS[key];
    return t(s.key) !== s.key ? t(s.key) : s.fallback;
  };
  const visible = filter === 'all' ? posts : allPosts.filter((p) => p.status === filter);
  const count = (key) => (key === 'all' ? posts.length : allPosts.filter((p) => p.status === key).length);
  return (
    <Card as="section" className="dash-card dash-queue" aria-labelledby="dash-upcoming-title">
      <CardHeader
        id="dash-upcoming-title"
        icon={CalendarDays}
        title="Post queue"
        subtitle="Scheduled posts and delivery issues"
        action={<Button as={Link} to="/calendar" variant="secondary" size="sm" iconRight={ChevronRight}>Open planner</Button>}
      />
      <div className="dash-filters" role="group" aria-label="Filter posts by status">
        {FILTERS.map((key) => (
          <button
            key={key}
            type="button"
            className={`dash-filter dash-filter--${key} ${filter === key ? 'is-active' : ''}`}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label(key)}<span className="dash-filter__count">{count(key)}</span>
          </button>
        ))}
      </div>
      {loading ? <ListSkeleton rows={3} /> : visible.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title={t('dashboard.noUpcomingTitle') || 'No scheduled posts'}
          description={t('dashboard.noUpcomingPosts') || 'No posts are scheduled yet. Create a post, then choose when it should go live.'}
          action={{ label: t('dashboard.schedulePost') || 'Schedule Post', as: Link, to: '/scheduler' }}
        />
      ) : (
        <ul className="dash-posts">
          {visible.slice(0, 3).map((post) => <PostRow key={post.id} post={post} />)}
        </ul>
      )}
    </Card>
  );
}

function RecentCard({ items, loading }) {
  const { t } = useLanguage();
  return (
    <Card as="section" className="dash-card" aria-labelledby="dash-recent-title">
      <CardHeader
        id="dash-recent-title"
        title={t('dashboard.recentContent') || 'Recent Activity'}
        subtitle={t('dashboard.recentSubtitle') || 'Generated content and projects'}
        action={<Button as={Link} to="/history" variant="secondary" size="sm" iconRight={ChevronRight}>{t('dashboard.viewHistory') || 'History'}</Button>}
      />
      {loading ? <ListSkeleton rows={3} /> : items.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title={t('dashboard.noRecentTitle') || 'No recent activity'}
          description={t('dashboard.noRecentContent') || 'Start creating posts with the AI Studio.'}
          action={{ label: t('nav.createPost') || 'Create Post', as: Link, to: '/create' }}
        />
      ) : (
        <ul className="dash-activity">
          {items.slice(0, 4).map((item) => {
            const type = ACTIVITY_TYPES[item.type] || { icon: FileText, key: 'dashboard.generatedContent' };
            const Icon = type.icon;
            return (
              <li className="dash-activity__row" key={item.id}>
                <span className="dash-activity__icon" aria-hidden="true"><Icon size={16} /></span>
                <div className="dash-activity__text">
                  <p className="dash-activity__title">{item.title || t(type.key)}</p>
                  {item.detail && <p className="dash-activity__detail">{item.detail}</p>}
                </div>
                <time className="dash-activity__time" dateTime={item.created_at} title={formatLocal(item.created_at)}>
                  {timeAgo(item.created_at)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function WeekPlanner({ posts, loading }) {
  const { t, language } = useLanguage();
  const today = new Date();
  const start = startOfWeek(today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    return day;
  });
  const end = new Date(days[6]);
  const range = `${start.toLocaleDateString(language, { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString(language, { month: 'short', day: 'numeric' })}`;

  return (
    <Card as="section" className="dash-card dash-weekly" aria-labelledby="dash-week-title">
      <CardHeader id="dash-week-title" icon={CalendarClock} title={t('dashboard.weeklyPlanner') || 'Week Planner'} subtitle={range} />
      {loading ? <Skeleton height={72} /> : (
        <ol className="dash-week">
          {days.map((day) => {
            const items = posts.filter((p) => {
              const at = parseUtc(p.scheduled_at);
              return at && isSameLocalDay(at, day);
            });
            const isToday = isSameLocalDay(day, today);
            return (
              <li
                key={day.toISOString()}
                className={`dash-day ${isToday ? 'is-today' : ''}`}
                aria-current={isToday ? 'date' : undefined}
                aria-label={`${day.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' })}: ${plural(items.length, 'post', 'posts')}`}
              >
                <span className="dash-day__name" aria-hidden="true">{day.toLocaleDateString(language, { weekday: 'short' })}</span>
                <span className="dash-day__num" aria-hidden="true">{day.getDate()}</span>
                <span className="dash-day__dots" aria-hidden="true">
                  {items.slice(0, 3).map((p) => <i key={p.id} className={`dash-dot dash-dot--${['published', 'failed'].includes(p.status) ? p.status : 'pending'}`} />)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <ul className="dash-legend">
        <li><i className="dash-dot dash-dot--published" aria-hidden="true" />{t('dashboard.statusPublished') || 'Published'}</li>
        <li><i className="dash-dot dash-dot--pending" aria-hidden="true" />{t('dashboard.scheduledStatus') || 'Scheduled'}</li>
        <li><i className="dash-dot dash-dot--failed" aria-hidden="true" />{t('dashboard.statusFailed') || 'Failed'}</li>
      </ul>
    </Card>
  );
}

function ChannelsCard({ accounts, loading, onConnect, onDisconnect }) {
  const { t } = useLanguage();
  const connected = accounts.filter((a) => a.connected).length;
  return (
    <Card as="section" className="dash-card dash-channels" aria-labelledby="dash-channels-title">
      <div className="dash-channels__header">
        <span className="dash-channels__heading-icon"><Users size={17}/></span>
        <h2 id="dash-channels-title">{t('dashboard.channelsLabel') || 'Connected Channels'}</h2>
        {!loading && <span className="dash-channels__count">{connected} of {accounts.length || 4} connected</span>}
        <Button as={Link} to="/channels" variant="secondary" size="sm" iconRight={ChevronRight}>Manage</Button>
      </div>
      {loading ? <ListSkeleton rows={4} /> : accounts.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No channels to show yet"
          description="Connect Instagram, Facebook, or LinkedIn to publish and schedule posts from Morrow."
          action={{ label: 'Connect a channel', as: Link, to: '/channels' }}
        />
      ) : (
        <ul className="dash-channel-list">
          {accounts.map((account) => (
            <li className="dash-channel dash-channel--icon-only" key={account.platform}>
              <span className={`dash-channel__brand dash-channel__brand--${account.platform}`} title={`${platformLabel(account.platform)} • ${account.connected ? (account.account_name || 'Connected') : 'Not connected'}`} aria-label={`${platformLabel(account.platform)} • ${account.connected ? (account.account_name || 'Connected') : 'Not connected'}`} role="img">
                <PlatformIcon platform={account.platform} />
              </span>
              {account.connected ? (
                <button type="button" className="dash-channel__action is-connected" aria-label={`Disconnect ${platformLabel(account.platform)}`} onClick={() => onDisconnect(account.platform)}>
                  <span className="dash-channel__action-dot" aria-hidden="true" /><span className="dash-channel__connected-label">Connected</span><span className="dash-channel__disconnect-label">Disconnect</span>
                </button>
              ) : (
                <button type="button" className="dash-channel__action is-disconnected" onClick={() => onConnect(account.platform)}>
                  Connect <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Guidance built from real workspace data, ending with a general planning tip. */
function NextStepsCard({ loading, connectedCount, failedCount, pendingReplies }) {
  const steps = [];
  if (!loading && connectedCount === 0) {
    steps.push({ key: 'connect', icon: Link2, tone: 'accent', title: 'Connect a social account', text: 'Publishing and scheduling need at least one connected channel.', to: '/channels' });
  }
  if (failedCount > 0) {
    steps.push({ key: 'failed', icon: AlertTriangle, tone: 'danger', title: `${plural(failedCount, 'post', 'posts')} failed to publish`, text: 'Open the planner to reschedule or remove them.', to: '/calendar' });
  }
  if (pendingReplies > 0) {
    steps.push({ key: 'replies', icon: MessageSquareReply, tone: 'purple', title: `${plural(pendingReplies, 'reply', 'replies')} waiting for approval`, text: 'Review AI drafts before they are sent.', to: '/ai-responder' });
  }
  if (!loading && connectedCount < 4) steps.push({ key: 'connect-more', icon: Link2, tone: 'accent', title: 'Connect TikTok', text: 'Add another channel to reach more of your audience.', to: '/channels' });
  if (!loading && failedCount === 0 && connectedCount > 0) steps.push({ key: 'schedule', icon: CalendarClock, tone: 'purple', title: 'Schedule your next post', text: 'Keep your publishing cadence moving.', to: '/calendar' });
  if (!loading && !steps.length) steps.push({ key: 'profile', icon: Check, tone: 'accent', title: 'Complete Business Profile', text: 'Keep your brand details ready for every post.', to: '/profile' });
  return (
    <Card as="section" className="dash-card dash-guide" aria-labelledby="dash-guide-title">
      <CardHeader id="dash-guide-title" title={steps.length ? 'Next steps' : 'Planning tip'} subtitle={steps.length ? 'Things that need your attention' : undefined} />
      <ul className="dash-guide__list">
          {steps.map(({ key, icon: Icon, tone, title, text, to }) => (
            <li key={key}>
              <Link to={to} className={`dash-guide__item dash-guide__item--${tone}`}>
                <span className="dash-guide__icon" aria-hidden="true"><Icon size={18} /></span>
                <span className="dash-guide__text"><strong>{title}</strong><span>{text}</span></span>
                <ChevronRight className="dash-guide__chevron" size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
      </ul>
    </Card>
  );
}

export default function Dashboard({ user, onLogout }) {
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activity, setActivity] = useState([]);
  const [posts, setPosts] = useState([]);
  const [pendingReplies, setPendingReplies] = useState(0);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [me, setMe] = useState(user);
  const { t } = useLanguage();

  useEffect(() => {
    let cancelled = false;
    const validateSession = async () => {
      try {
        const { data } = await api.get('/auth/me');
        if (!cancelled) setMe({ ...user, ...data });
      } catch (err) {
        const status = err.response?.status;
        if (status === 401 && !isLocalUiPreview()) {
          onLogout();
          return;
        }
        if (status === 401) return;
        if (status === 402) {
          window.dispatchEvent(new CustomEvent('brandora:upgrade-required'));
        }
      }
    };
    validateSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchAccounts = async () => {
    try {
      const { data } = await api.get('/social/accounts');
      setAccounts(Array.isArray(data) ? data : []);
    } catch (err) {
      if (isLocalUiPreview() && err.response?.status === 401) return;
      const detail = err.response?.data?.detail || err.message || t('dashboard.loadAccountsError');
      toast.error(detail);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
    Promise.all([
      api.get('/user/history'),
      api.get('/calendar/posts'),
    ]).then(([historyResponse, postsResponse]) => {
      setActivity(historyResponse.data?.items || []);
      setPosts(Array.isArray(postsResponse.data) ? postsResponse.data : postsResponse.data?.posts || []);
    }).catch((err) => {
      if (err.response?.status !== 401) console.error('Workspace preview load failed:', err);
    }).finally(() => setWorkspaceLoading(false));
    // Reply approvals waiting in the AI Responder queue (optional; silent on failure).
    api.get('/responder/stats')
      .then(({ data }) => setPendingReplies(Number(data?.pending) || 0))
      .catch(() => {});
  }, []);

  const handleConnect = async (platform) => {
    try {
      const { data } = await api.get(`/social/connect/${platform}`, { withCredentials: true }); // lets the API set the TikTok state cookie
      if (data.auth_url) {
        window.location.href = data.auth_url;
      } else {
        toast.error(t('dashboard.noAuthUrl', { platform }));
      }
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || t('dashboard.connectFailed', { platform });
      toast.error(detail);
    }
  };

  const handleDisconnect = async (platform) => {
    try {
      await api.delete(`/social/disconnect/${platform}`);
      toast.success(t('dashboard.disconnected', { platform }));
      fetchAccounts();
    } catch (err) {
      toast.error(err.response?.data?.detail || t('dashboard.disconnectFailed', { platform }));
    }
  };

  const safeAccounts = Array.isArray(accounts) ? accounts : [];
  const connectedCount = safeAccounts.filter((a) => a.connected).length;
  const upcoming = useMemo(() => {
    const now = new Date();
    return posts
      .filter((post) => post.status !== 'published' && (parseUtc(post.scheduled_at) || 0) >= now)
      .sort((a, b) => parseUtc(a.scheduled_at) - parseUtc(b.scheduled_at));
  }, [posts]);

  const failedPosts = useMemo(() => posts.filter((post) => post.status === 'failed'), [posts]);
  const queuePosts = useMemo(
    () => [...upcoming, ...failedPosts].sort((a, b) => (parseUtc(a.scheduled_at) || 0) - (parseUtc(b.scheduled_at) || 0)),
    [upcoming, failedPosts],
  );

  const displayName = (me?.username || '').split('@')[0];
  const firstRun = !workspaceLoading && !loading && posts.length === 0 && connectedCount === 0;
  const welcomeBack = t('dashboard.welcome') || 'Welcome back';
  const greeting = firstRun ? 'Welcome to Morrow' : displayName ? `${welcomeBack}, ${displayName}` : welcomeBack;
  const lead = marketingAdvice(me?.profile, posts, upcoming, failedPosts.length);

  return (
    <>
      <WorkspaceShell user={me} onLogout={onLogout} active="dashboard">
        <div className="m-page dash">
          <DashboardHero greeting={greeting} lead={lead} connectedCount={loading ? 1 : connectedCount} />
          <DashboardStats posts={posts} accounts={safeAccounts} loading={workspaceLoading || loading} me={me} />
          <div className="dash-channels-wide">
              <ChannelsCard
                accounts={safeAccounts}
                loading={loading}
                onConnect={handleConnect}
                onDisconnect={handleDisconnect}
              />
          </div>
          <ConnectedAnalytics />
        </div>
      </WorkspaceShell>

      <GuideBot onNavigate={navigate} />
    </>
  );
}
