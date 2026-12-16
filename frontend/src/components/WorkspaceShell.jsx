import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bot, Building2, CalendarDays, ChevronRight, CreditCard, History, Image, LayoutDashboard, Megaphone,
  LogOut, LucideProvider, Menu, Plus, Settings, UserRound, Users, X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { Badge, Button, IconButton } from './ui';
import { BRAND_NAME } from './ui/Logo';
import LanguageSelector from './LanguageSelector';
import NotificationBell from './NotificationBell';
import './WorkspaceShell.css';

/**
 * App chrome: icon rail + topbar around every signed-in screen.
 *
 *   >= 768px  Persistent labeled navigation.
 *   <= 767px  off-canvas drawer behind the menu button, icon + label rows.
 *
 * `legacy` keeps screens that are not yet converted to the Morrow design on the
 * old dark canvas they were styled for. Remove the prop from each page as it is
 * converted, then delete the prop and the .legacy-canvas rule.
 */
export default function WorkspaceShell({ user, onLogout, children, active, legacy = false }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileCloseRef = useRef(null);
  const menuButtonRef = useRef(null);
  const location = useLocation();
  const { t } = useLanguage();

  const currentPath = location.pathname.replace(/^\//, '') || 'dashboard';
  const activeRoute = active || (currentPath === 'scheduler' ? 'calendar' : currentPath);

  const navItems = [
    { label: t('nav.dashboard'), to: '/dashboard', icon: LayoutDashboard, key: 'dashboard' },
    { label: t('nav.imageStudio'), to: '/image-studio', icon: Image, key: 'image-studio' },
    { label: t('nav.marketing') || 'Marketing', to: '/marketing', icon: Megaphone, key: 'marketing' },
    { label: t('nav.calendar'), to: '/calendar', icon: CalendarDays, key: 'calendar' },
    { label: t('dashboard.channelsLabel') || 'Channels', to: '/channels', icon: Users, key: 'channels' },
    { label: t('nav.aiResponder'), to: '/ai-responder', icon: Bot, key: 'ai-responder' },
    { label: t('nav.history'), to: '/history', icon: History, key: 'history' },
    { label: t('profile.title'), to: '/business-profile', icon: Building2, key: 'business-profile' },
    ...(user?.is_admin || user?.email === 'maria.ai.tech@gmail.com'
      ? [{ label: t('nav.admin'), to: '/admin', icon: Settings, key: 'admin' }]
      : []),
  ];
  const current = navItems.find((item) => item.key === activeRoute) || navItems[0];

  const close = () => setMobileOpen(false);
  const openNavigation = () => {
    setMobileOpen(true);
    requestAnimationFrame(() => mobileCloseRef.current?.focus());
  };
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMobileOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const displayName = user?.display_name || (user?.username || '').split('@')[0] || t('nav.workspaceUser');
  const businessName = user?.profile?.business_name || (user?.is_unlimited ? t('dashboard.proMember') : t('dashboard.freeWorkspace'));
  const credits = user?.is_unlimited ? t('nav.creditsUnlimited') : t('nav.credits', { count: user?.free_tokens ?? 0 });
  return (
    <LucideProvider size={18} strokeWidth={1.5}>
      <div className="m-app">
        <a className="m-skip-link" href="#main-content">{t('nav.skipToContent')}</a>

        <aside
          className={`m-sidebar ${mobileOpen ? 'is-open' : ''}`}
          aria-label={t('nav.mainNavigation')}
        >
          <div className="m-sidebar__head">
            <Link to="/dashboard" className="m-sidebar__brand" onClick={close} aria-label={`${BRAND_NAME} – ${t('nav.dashboard')}`}>
              <img className="m-sidebar__mark" src="/logo.png" alt="" width={34} height={34} />
              <span className="m-sidebar__brand-name m-sidebar__label">{BRAND_NAME}</span>
            </Link>
            <IconButton ref={mobileCloseRef} className="m-sidebar__close-mobile" icon={X} label={t('nav.closeNavigation')} onClick={close} />
          </div>

          <Link
            to="/create"
            className="m-rail-create"
            onClick={close}
            aria-label={t('nav.createPost')}
            aria-current={activeRoute === 'create' ? 'page' : undefined}
          >
            <span className="m-rail-create__icon" aria-hidden="true"><Plus size={22} strokeWidth={2.25} /></span>
            <span className="m-sidebar__label">{t('nav.createPost')}</span>
          </Link>

          <nav className="m-nav" aria-label={t('dashboard.workspaceSection')}>
            <span className="m-nav__heading m-sidebar__label">{t('dashboard.workspaceSection')}</span>
            {navItems.map(({ key, to, label, icon: Icon }) => (
              <Link
                key={key}
                to={to}
                className="m-nav__link"
                aria-current={activeRoute === key ? 'page' : undefined}
                aria-label={label}
                onClick={close}
              >
                <span className="m-nav__icon" aria-hidden="true"><Icon /></span>
                <span className="m-sidebar__label">{label}</span>
              </Link>
            ))}
          </nav>

          <div className="m-sidebar__footer">
            <button
              type="button"
              className="m-nav__link"
              aria-label={t('nav.billing')}
              onClick={() => { close(); window.dispatchEvent(new CustomEvent('brandora:upgrade-required')); }}
            >
              <span className="m-nav__icon" aria-hidden="true"><CreditCard /></span>
              <span className="m-sidebar__label">{t('nav.billing')}</span>
            </button>
            <button type="button" className="m-nav__link" aria-label={t('nav.logout')} onClick={onLogout}>
              <span className="m-nav__icon" aria-hidden="true"><LogOut /></span>
              <span className="m-sidebar__label">{t('nav.logout')}</span>
            </button>
          </div>
        </aside>
        {mobileOpen && <button type="button" className="m-scrim" aria-label={t('nav.closeNavigation')} onClick={close} />}

        <div className="m-main">
          <header className="m-topbar">
            <IconButton ref={menuButtonRef} className="m-topbar__menu" icon={Menu} label={t('nav.openNavigation')} onClick={openNavigation} />
            <nav className="m-breadcrumb" aria-label={t('nav.breadcrumb')}>
              <span>{t('dashboard.workspaceSection')}</span>
              <ChevronRight aria-hidden="true" />
              <span aria-current="page">{currentPath === 'profile' ? t('profile.accountTitle') : currentPath === 'scheduler' ? 'Schedule a post' : activeRoute === 'create' ? t('nav.createPost') : current?.label || t('nav.dashboard')}</span>
            </nav>
            <div className="m-topbar__actions">
              <Badge tone="accent-2" className="m-topbar__credits morrow-yellow-badge">{credits}</Badge>
              <NotificationBell />
              <LanguageSelector />
              <Button
                variant="secondary"
                size="sm"
                icon={LogOut}
                className="m-topbar__logout"
                aria-label={t('nav.logout')}
                title={t('nav.logout')}
                onClick={onLogout}
              >
                <span>{t('nav.logout')}</span>
              </Button>
              <Link
                className="m-user"
                to="/profile"
                aria-label={`Open profile for ${displayName}`}
                title="Open profile"
              >
                <span className="m-user__avatar" aria-hidden="true">
                  {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : displayName.charAt(0).toUpperCase()}
                </span>
                <span className="m-user__text">
                  <span className="m-user__name"><span>{displayName}</span><UserRound className="m-user__profile-icon" size={14} aria-hidden="true" /></span>
                  <span className="m-user__meta">{businessName}</span>
                </span>
              </Link>
            </div>
          </header>
          <main id="main-content" tabIndex={-1} className={`m-content${activeRoute === 'marketing' ? ' m-content--marketing' : ''}`}>
            {children}
          </main>
        </div>
      </div>
    </LucideProvider>
  );
}
