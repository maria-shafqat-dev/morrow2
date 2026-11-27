import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, Bot, CalendarClock, CalendarDays, ChevronRight,
  FileText, Film, Link2, MessageSquareReply, PenLine, Users,
  Image as ImageIcon, LineChart, Sparkles, TrendingUp,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useLanguage } from '../i18n/LanguageContext';
import { isLocalUiPreview } from '../auth';
import GuideBot from '../components/GuideBot';
import WorkspaceShell from '../components/WorkspaceShell';
import {
  Badge, Button, Card, CardHeader, EmptyState, PlatformTile,
  Skeleton, platformLabel,
} from '../components/ui';
import { formatLocal, isSameLocalDay, parseUtc, startOfWeek, timeAgo } from '../utils/time';
import campaignImage1 from '../assets/campaignimg-1.png';
import campaignImage2 from '../assets/campaignimg-2.png';
import campaignImage3 from '../assets/campaignimg-3.png';
import campaignImage4 from '../assets/campaignimg-4.png';
import './Dashboard.css';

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
      <CardHeader
        id="dash-channels-title"
        icon={Users}
        title={t('dashboard.channelsLabel') || 'Connected Channels'}
        subtitle={loading ? ' ' : t('dashboard.channelsSummary', { connected, total: accounts.length || 4 })}
        action={<Button as={Link} to="/channels" variant="secondary" size="sm" iconRight={ChevronRight}>Manage</Button>}
      />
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
            <li className="dash-channel" key={account.platform}>
              <PlatformTile platform={account.platform} size="sm" />
              <div className="dash-channel__text">
                <p className="dash-channel__name">{platformLabel(account.platform)}</p>
                {account.connected ? (
                  <p className="dash-channel__status dash-channel__status--on">
                    <span className="dash-channel__dot" aria-hidden="true" />
                    {account.account_name || t('dashboard.connectedStatus') || 'Connected'}
                  </p>
                ) : (
                  <p className="dash-channel__status">{t('dashboard.awaitingConnection') || 'Not connected'}</p>
                )}
              </div>
              {account.connected ? (
                <button type="button" className="dash-channel__action is-connected" onClick={() => onDisconnect(account.platform)}>
                  <span className="dash-channel__action-dot" aria-hidden="true" />Disconnect
                </button>
              ) : (
                <button type="button" className="dash-channel__action" onClick={() => onConnect(account.platform)}>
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
  if (steps.length === 0) return null;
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
          <div className="dash-grid dash-grid--dashboard">
            <div className="dash-col">
              <UpcomingCard posts={queuePosts} allPosts={posts} loading={workspaceLoading} />
              <RecentCard items={activity} loading={workspaceLoading} />
            </div>
            <div className="dash-col">
              <WeekPlanner posts={posts} loading={workspaceLoading} />
              <ChannelsCard
                accounts={safeAccounts}
                loading={loading}
                onConnect={handleConnect}
                onDisconnect={handleDisconnect}
              />
              <NextStepsCard
                loading={loading}
                connectedCount={connectedCount}
                failedCount={failedPosts.length}
                pendingReplies={pendingReplies}
              />
            </div>
          </div>
        </div>
      </WorkspaceShell>

      <GuideBot onNavigate={navigate} />
    </>
  );
}
