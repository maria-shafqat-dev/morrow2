import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCheck, ShieldAlert, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { isAuthenticated } from '../auth';
import { formatLocal, timeAgo } from '../utils/time';
import { Badge, Button } from './ui';
import './NotificationBell.css';

const POLL_MS = 30000;

export default function NotificationBell() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const lastUnread = useRef(null);
  const boxRef = useRef(null);

  const load = useCallback(async () => {
    if (!isAuthenticated()) return;
    try {
      const { data } = await api.get('/responder/notifications');
      setItems((data.items || []).filter((n) => !n.read));
      setUnread(data.unread || 0);
      if (lastUnread.current !== null && data.unread > lastUnread.current) {
        const newest = (data.items || []).find((n) => !n.read);
        if (newest) toast(newest.title, { icon: newest.type === 'reply_failed' ? '⚠️' : '🛡️' });
        window.dispatchEvent(new CustomEvent('brandora:responder-updated'));
      }
      lastUnread.current = data.unread || 0;
    } catch {
      /* the bell must never break the page */
    }
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    const refresh = () => load();
    window.addEventListener('brandora:notifications-refresh', refresh);
    return () => { window.clearInterval(id); window.removeEventListener('brandora:notifications-refresh', refresh); };
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const markAll = async () => {
    try {
      await api.post('/responder/notifications/read', {});
      setItems((list) => list.map((n) => ({ ...n, read: true })));
      setUnread(0);
      lastUnread.current = 0;
    } catch { /* ignore */ }
  };

  const clearAll = async () => {
    if (items.length === 0) return;
    try {
      try {
        await api.delete('/responder/notifications');
      } catch (err) {
        if (err.response?.status !== 404) throw err;
        // Older running backend builds can dismiss alerts through the existing read endpoint.
        await api.post('/responder/notifications/read', {});
      }
      setItems([]);
      setUnread(0);
      lastUnread.current = 0;
      toast.success('Notifications cleared');
    } catch {
      toast.error('Could not clear notifications');
    }
  };

  const openItem = async (n) => {
    setOpen(false);
    if (!n.read) {
      api.post('/responder/notifications/read', { ids: [n.id] }).catch(() => {});
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      lastUnread.current = Math.max(0, (lastUnread.current || 1) - 1);
    }
    navigate('/ai-responder?tab=queue');
  };

  return (
    <div className="m-bell" ref={boxRef}>
      <button
        type="button"
        className={`m-bell__trigger group relative inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white bg-gradient-to-br from-white via-slate-50 to-slate-100 shadow-[0_6px_16px_rgba(15,23,42,0.08),inset_0_2px_3px_rgba(255,255,255,0.9)] transition-transform duration-200 hover:scale-105 active:scale-95 ${unread > 0 ? 'has-unread' : ''}`}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <svg className="m-bell__art" viewBox="0 0 40 40" aria-hidden="true">
          <defs>
            <linearGradient id="morrow-bell-body" x1="9" y1="8" x2="31" y2="33" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FDE047" />
              <stop offset=".48" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id="morrow-bell-rim" x1="10" y1="28" x2="30" y2="32" gradientUnits="userSpaceOnUse">
              <stop stopColor="#92400E" />
              <stop offset=".5" stopColor="#78350F" />
              <stop offset="1" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id="morrow-bell-clapper" x1="17" y1="31" x2="24" y2="38" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FDE68A" />
              <stop offset=".55" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id="morrow-bell-gloss" x1="11" y1="11" x2="19" y2="23" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFDF2" stopOpacity=".96" />
              <stop offset="1" stopColor="#FFF7D6" stopOpacity=".08" />
            </linearGradient>
          </defs>
          <g className="m-bell__swing">
            <path d="M17 8a3 3 0 0 1 6 0" fill="none" stroke="#B45309" strokeWidth="2.5" />
            <path d="M18 7.8a2 2 0 0 1 4 0" fill="none" stroke="#FDE68A" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M11 26.5c1.2-2.1 1.8-4.4 1.8-7.5 0-5.3 2.8-8.8 7.2-8.8s7.2 3.5 7.2 8.8c0 3.1.6 5.4 1.8 7.5.6 1 .1 2.3-1.1 2.3H12.1c-1.2 0-1.7-1.3-1.1-2.3Z" fill="url(#morrow-bell-body)" stroke="#B45309" strokeOpacity=".6" strokeWidth=".8" />
            <path d="M13.1 19.8c0-4.9 2.3-7.8 5.5-8.3-2.2 2.5-2.7 5.8-2.8 8.4-.1 2.4-.6 4.7-1.4 6.2h-2.2c.7-1.7.9-3.7.9-6.3Z" fill="url(#morrow-bell-gloss)" />
            <path d="M10.4 27.1c0-.9.7-1.6 1.6-1.6h16c.9 0 1.6.7 1.6 1.6v.2c0 1.2-.9 2.1-2.1 2.1H12.5c-1.2 0-2.1-.9-2.1-2.1v-.2Z" fill="url(#morrow-bell-rim)" stroke="#78350F" strokeOpacity=".55" strokeWidth=".6" />
            <path d="M15.5 29.2h9l-2.1 3.1h-4.8l-2.1-3.1Z" fill="#B45309" />
            <circle cx="20" cy="34.5" r="3.1" fill="url(#morrow-bell-clapper)" stroke="#B45309" strokeWidth=".7" />
            <ellipse cx="19" cy="33.5" rx="1.25" ry=".7" fill="#FFF7D6" fillOpacity=".72" />
          </g>
        </svg>
        <span
          className={`m-bell__badge ${unread > 0 ? 'is-visible' : ''}`}
          aria-hidden="true"
        >
          <span className="m-bell__badge-ping" />
          <span className="m-bell__badge-count">{unread > 9 ? '9+' : unread}</span>
        </span>
      </button>
      {open && (
        <div className="m-popover m-bell__panel" role="dialog" aria-label="Notifications">
          <div className="m-bell__head">
            <p className="m-bell__title">Alerts</p>
            <div className="m-bell__head-actions">
              {unread > 0 && <Badge tone="accent">{unread} unread</Badge>}
              <button type="button" className="m-bell__clear" onClick={clearAll} disabled={items.length === 0}>
                <Trash2 size={14} aria-hidden="true" /> Clear
              </button>
            </div>
          </div>
          {items.length === 0 ? (
            <p className="m-bell__empty">No alerts yet. Messages that need your approval show up here.</p>
          ) : (
            <ul className="m-bell__list">
              {items.map((n) => {
                const failed = n.type === 'reply_failed';
                const Icon = failed ? AlertTriangle : ShieldAlert;
                return (
                  <li key={n.id}>
                    <button type="button" className="m-bell__item" onClick={() => openItem(n)}>
                      <span className={`m-bell__icon m-bell__icon--${failed ? 'danger' : 'warning'}`} aria-hidden="true">
                        <Icon size={16} strokeWidth={1.5} />
                      </span>
                      <span className="m-bell__copy">
                        <strong>{n.title}</strong>
                        <span>{n.body}</span>
                        <time dateTime={n.created_at} title={formatLocal(n.created_at)}>{timeAgo(n.created_at)}</time>
                      </span>
                      {!n.read && <span className="m-bell__unread"><span className="m-sr-only">Unread</span></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="m-bell__foot">
            {unread > 0 && <Button variant="ghost" icon={CheckCheck} onClick={markAll}>Mark all read</Button>}
            <Button variant="ghost" onClick={() => { setOpen(false); navigate('/ai-responder?tab=queue'); }}>
              Open approval queue
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
