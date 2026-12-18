import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Clock3, Layers, Plus, Repeat2, RotateCcw, Save, StickyNote, Trash2, X, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { ensureToken } from '../api/tokens';
import { useLanguage } from '../i18n/LanguageContext';
import WorkspaceShell from '../components/WorkspaceShell';
import { isLocalUiPreview } from '../auth';
import { FaFacebookF, FaInstagram, FaLinkedinIn } from 'react-icons/fa';

const PLATFORMS = [
  { value: 'facebook', label: 'Facebook' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'instagram', label: 'Instagram' },
];

const WEEKDAYS = ['weekdayMon', 'weekdayTue', 'weekdayWed', 'weekdayThu', 'weekdayFri', 'weekdaySat', 'weekdaySun'];

// Industry-standard best posting times (shown as smart recommendations)
const BEST_TIMES = [
  { platform: 'Instagram', key: 'bestTimeInstagram' },
  { platform: 'Facebook', key: 'bestTimeFacebook' },
  { platform: 'LinkedIn', key: 'bestTimeLinkedIn' },
];
const BEST_TIME_ICONS = { LinkedIn: FaLinkedinIn, Instagram: FaInstagram, Facebook: FaFacebookF };

// The two things a user can do from a calendar day.
const DAY_ACTIONS = [
  { id: 'note', icon: StickyNote, labelKey: 'calendar.modalPersonalNote', hint: 'A private reminder for this day' },
  { id: 'bulk', icon: Layers, labelKey: 'calendar.modalBulkQueue', hint: 'Schedule several posts at once' },
];

const toLocalInput = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const FIXED_CALENDAR_EVENTS = [
  { month: 1, day: 1, name: "New Year's Day", kind: 'international' },
  { month: 2, day: 5, name: 'Kashmir Solidarity Day', kind: 'pakistan' },
  { month: 3, day: 8, name: "International Women's Day", kind: 'international' },
  { month: 3, day: 23, name: 'Pakistan Day', kind: 'pakistan' },
  { month: 4, day: 22, name: 'Earth Day', kind: 'international' },
  { month: 5, day: 1, name: 'Labour Day', kind: 'pakistan' },
  { month: 6, day: 5, name: 'World Environment Day', kind: 'international' },
  { month: 8, day: 14, name: 'Independence Day', kind: 'pakistan' },
  { month: 9, day: 8, name: 'International Literacy Day', kind: 'international' },
  { month: 10, day: 31, name: 'Halloween', kind: 'international' },
  { month: 11, day: 9, name: 'Iqbal Day', kind: 'pakistan' },
  { month: 12, day: 10, name: 'Human Rights Day', kind: 'international' },
  { month: 12, day: 25, name: 'Quaid-e-Azam Day', kind: 'pakistan' },
  { month: 12, day: 25, name: 'Christmas', kind: 'international' },
];

const islamicCalendarFormatter = (() => {
  try { return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'long' }); }
  catch { return null; }
})();

function getCalendarEvents(date) {
  const events = FIXED_CALENDAR_EVENTS.filter((event) => event.month === date.getMonth() + 1 && event.day === date.getDate());
  if (!islamicCalendarFormatter) return events;
  try {
    const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    const parts = islamicCalendarFormatter.formatToParts(noon);
    const day = Number(parts.find((part) => part.type === 'day')?.value);
    const month = (parts.find((part) => part.type === 'month')?.value || '').normalize('NFKD').replace(/[^\p{L}]/gu, '').toLowerCase();
    if (day === 1 && month.includes('ramadan')) events.push({ name: 'Ramadan begins (approx.)', kind: 'islamic', approximate: true });
    if (day === 1 && month.includes('shawwal')) events.push({ name: 'Eid al-Fitr (approx.)', kind: 'islamic', approximate: true });
    if (day === 10 && month.includes('hijjah')) events.push({ name: 'Eid al-Adha (approx.)', kind: 'islamic', approximate: true });
    if (day === 1 && month.includes('muharram')) events.push({ name: 'Islamic New Year (approx.)', kind: 'islamic', approximate: true });
    if (day === 10 && month.includes('muharram')) events.push({ name: 'Day of Ashura (approx.)', kind: 'islamic', approximate: true });
    if (day === 12 && month.includes('rabii')) events.push({ name: 'Mawlid (approx.)', kind: 'islamic', approximate: true });
  } catch { /* Keep fixed-date events available if the browser lacks lunar-calendar data. */ }
  return events;
}

function Calendar({ user, onLogout }) {
  const { t, language } = useLanguage();
  const [posts, setPosts] = useState([]);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('month');
  const [refDate, setRefDate] = useState(new Date());
  const [modal, setModal] = useState(false);
  const [modalTab, setModalTab] = useState('note');
  const [selDate, setSelDate] = useState(new Date());
  const [pageTab, setPageTab] = useState('calendar'); // calendar | notes

  const [bulkText, setBulkText] = useState('');
  const [saving, setSaving] = useState(false);

  // note form
  const [noteText, setNoteText] = useState('');
  const [notify, setNotify] = useState(false);
  const [notifyAt, setNotifyAt] = useState('');
  const modalRef = useRef(null);

  useEffect(() => {
    if (!modal) return undefined;
    const previousFocus = document.activeElement;
    const panel = modalRef.current;
    const getFocusable = () => panel?.querySelectorAll('button:not(:disabled), textarea:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])') || [];
    getFocusable()[0]?.focus();
    const handleKeys = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setModal(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (!items.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault(); items[items.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
        event.preventDefault(); items[0].focus();
      }
    };
    document.addEventListener('keydown', handleKeys);
    return () => {
      document.removeEventListener('keydown', handleKeys);
      previousFocus?.focus?.();
    };
  }, [modal]);

  const fetchPosts = async () => {
    try {
      const { data } = await api.get('/calendar/posts');
      setPosts(Array.isArray(data) ? data : Array.isArray(data?.posts) ? data.posts : []);
    } catch (err) {
      if (!(isLocalUiPreview() && err.response?.status === 401)) toast.error(err.response?.data?.detail || t('calendar.loadError'));
    } finally {
      setLoading(false);
    }
  };

  const fetchNotes = async () => {
    try {
      const { data } = await api.get('/calendar/notes');
      setNotes(Array.isArray(data) ? data : Array.isArray(data?.notes) ? data.notes : []);
    } catch {
      /* non-fatal */
    }
  };

  useEffect(() => {
    fetchPosts();
    fetchNotes();
    const t = setInterval(() => { fetchPosts(); fetchNotes(); }, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Notification simulation: fire reminders that are due ----
  useEffect(() => {
    const fireDue = async () => {
      const now = Date.now();
      for (const n of notes) {
        if (!n.notify || n.notified || !n.notify_at) continue;
        const due = new Date(n.notify_at).getTime();
        if (!isNaN(due) && due <= now) {
          toast(t('calendar.reminderToast', { note: n.note }), { icon: <Bell size={18} aria-hidden="true" />, duration: 8000 });
          try {
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(t('calendar.notificationTitle'), { body: n.note });
            }
          } catch { /* ignore */ }
          try {
            await api.patch(`/calendar/notes/${n.id}/notify`);
            setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, notified: true } : x)));
          } catch { /* ignore */ }
        }
      }
    };
    fireDue();
    const iv = setInterval(fireDue, 20000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  const postsByDay = useMemo(() => {
    const map = {};
    for (const p of posts) {
      const k = dayKey(new Date(p.scheduled_at));
      (map[k] = map[k] || []).push(p);
    }
    return map;
  }, [posts]);

  const notesByDay = useMemo(() => {
    const map = {};
    for (const n of notes) {
      if (!n.date) continue;
      (map[n.date] = map[n.date] || []).push(n);
    }
    return map;
  }, [notes]);

  // ---- Month grid ----
  const monthCells = useMemo(() => {
    const y = refDate.getFullYear();
    const m = refDate.getMonth();
    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(y, m, 1 - offset);
    return Array.from({ length: 42 }, (_, i) =>
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [refDate]);
  const eventsByDay = useMemo(() => Object.fromEntries(monthCells.map((date) => [dayKey(date), getCalendarEvents(date)])), [monthCells]);
  const monthLabel = refDate.toLocaleDateString(language, { month: 'long', year: 'numeric' });

  // ---- Week grid ----
  const weekCells = useMemo(() => {
    const offset = (refDate.getDay() + 6) % 7;
    const monday = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate() - offset);
    return Array.from({ length: 7 }, (_, i) =>
      new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  }, [refDate]);

  const shift = (dir) => {
    setRefDate((d) => {
      if (view === 'month') return new Date(d.getFullYear(), d.getMonth() + dir, 1);
      const next = new Date(d);
      next.setDate(next.getDate() + dir * 7);
      return next;
    });
  };

  const openDay = (d) => {
    setSelDate(d);
    setBulkText('');
    setNoteText(''); setNotify(false);
    setNotifyAt(`${toLocalInput(d)}T10:00`);
    setModalTab('note');
    setModal(true);
  };

  const openDayFromKeyboard = (event, date) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openDay(date);
    }
  };

  const submitBulk = async () => {
    const lines = bulkText.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return toast.error(t('calendar.enterOneLine'));
    const postsArr = [];
    for (const line of lines) {
      const parts = line.split('|').map((s) => s.trim());
      if (parts.length < 3) continue;
      const [datetime, plats, ...rest] = parts;
      const content = rest.join('|').trim();
      const dt = new Date(datetime.replace(' ', 'T'));
      if (isNaN(dt)) continue;
      postsArr.push({
        scheduled_at: dt.toISOString(),
        platforms: plats.split(',').map((s) => s.trim()).filter((p) => PLATFORMS.some((x) => x.value === p)),
        content,
      });
    }
    if (postsArr.length === 0) return toast.error(t('calendar.noValidLines'));
    if (!ensureToken()) return;
    setSaving(true);
    try {
      const { data } = await api.post('/calendar/bulk', { posts: postsArr });
      toast.success(t('calendar.bulkQueued', { count: data.count }));
      setModal(false);
      setBulkText('');
      await fetchPosts();
    } catch (err) {
      const detail = err.response?.data?.detail;
      toast.error(typeof detail === 'string' ? detail : 'Bulk queue failed');
    } finally {
      setSaving(false);
    }
  };

  const submitNote = async () => {
    if (!noteText.trim()) return toast.error(t('calendar.writeNoteOrReminder'));
    setSaving(true);
    try {
      if (notify && 'Notification' in window && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch { /* ignore */ }
      }
      const body = {
        date: toLocalInput(selDate),
        note: noteText.trim(),
        notify,
        notify_at: notify && notifyAt ? new Date(notifyAt).toISOString() : null,
      };
      await api.post('/calendar/notes', body);
      toast.success(t('calendar.noteSaved'));
      setModal(false);
      await fetchNotes();
    } catch (err) {
      toast.error(err.response?.data?.detail || t('calendar.saveNoteError'));
    } finally {
      setSaving(false);
    }
  };

  const deletePost = async (id) => {
    if (!window.confirm(t('calendar.confirmDeletePost'))) return;
    try {
      await api.delete(`/calendar/post/${id}`);
      toast.success(t('calendar.deleted'));
      await fetchPosts();
    } catch (err) {
      toast.error(err.response?.data?.detail || t('calendar.deleteFailed'));
    }
  };

  const deleteNote = async (id) => {
    try {
      await api.delete(`/calendar/notes/${id}`);
      toast.success(t('calendar.noteRemoved'));
      await fetchNotes();
    } catch (err) {
      toast.error(err.response?.data?.detail || t('calendar.deleteFailed'));
    }
  };

  const toggleNoteComplete = async (n) => {
    try {
      await api.put(`/calendar/notes/${n.id}`, { completed: !n.completed });
      setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, completed: !x.completed } : x)));
    } catch {
      toast.error(t('calendar.couldNotUpdateNote'));
    }
  };

  const PostChip = ({ p }) => (
    <div className={`month-post ${p.status === 'published' ? 'pub' : p.status === 'failed' ? 'failed' : ''}`} title={p.content} onClick={(event) => event.stopPropagation()}>
      <span className="mp-time">{new Date(p.scheduled_at).toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit' })}</span>
      {p.content.slice(0, 24)}
      {p.recurring && <Repeat2 className="mp-recurring" size={11} aria-label="Recurring post" />}
    </div>
  );

  const NoteChip = ({ n }) => (
    <div className={`cal-note ${n.notified ? 'done' : ''}`} title={n.note} onClick={(event) => event.stopPropagation()}>
      {n.notify && <Bell className="note-bell" size={11} aria-label="Reminder set" />}
      {n.note.slice(0, 22)}
    </div>
  );

  const BestTimes = () => (
    <ul className="best-times" aria-labelledby="qm-best-times-title">
      {BEST_TIMES.map((b) => {
        const Icon = BEST_TIME_ICONS[b.platform];
        return (
          <li key={b.platform} className={`best-time-badge best-time-badge--${b.platform.toLowerCase()}`}>
            <span className="bt-tile" aria-hidden="true"><Icon className="bt-ico" /></span>
            <b>{b.platform}</b>
            <span className="best-time-badge__schedule"><Clock3 size={14} aria-hidden="true" /> {t('calendar.' + b.key)}</span>
          </li>
        );
      })}
    </ul>
  );

  const dayLabel = (date) => date.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' });

  // Arrow keys move between the Personal note / Bulk queue tabs (WAI-ARIA tabs pattern).
  const onTabKeyDown = (event) => {
    const index = DAY_ACTIONS.findIndex((a) => a.id === modalTab);
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % DAY_ACTIONS.length;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + DAY_ACTIONS.length) % DAY_ACTIONS.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = DAY_ACTIONS.length - 1;
    if (next === null) return;
    event.preventDefault();
    setModalTab(DAY_ACTIONS[next].id);
    document.getElementById(`qm-tab-${DAY_ACTIONS[next].id}`)?.focus();
  };

  return (
    <>
      <WorkspaceShell user={user} onLogout={onLogout} active="calendar">
      <div className="m-page calendar-page">
        <header className="cal-header">
          <div className="cal-header__top">
            <div className="cal-title">
              <span className="cal-header__eyebrow">MORROW CONTENT WORKSPACE</span>
              <h1>Planner</h1>
              <p>See what is scheduled and choose a time for your next post.</p>
            </div>
          </div>
          <div className="cal-header__bottom">
            <div className="cal-subtabs" role="group" aria-label="Planner sections">
              <button type="button" aria-pressed={pageTab === 'calendar'} className={`cal-subtab ${pageTab === 'calendar' ? 'active' : ''}`} onClick={() => setPageTab('calendar')}><CalendarDays size={16} aria-hidden="true" /> {t('calendar.tabCalendar')}</button>
              <button type="button" aria-pressed={pageTab === 'notes'} className={`cal-subtab ${pageTab === 'notes' ? 'active' : ''}`} onClick={() => setPageTab('notes')}><StickyNote size={16} aria-hidden="true" /> {t('calendar.tabNotes')}{notes.length > 0 && <span className="cal-subtab__count">{notes.length}</span>}</button>
            </div>
            <Link className="cal-btn cal-schedule-link morrow-yellow-action" to="/scheduler"><CalendarPlus size={17} aria-hidden="true" /> Schedule a post</Link>
          </div>
        </header>

        <div className="cal-toolbar">
          {pageTab === 'calendar' && (
            <div className="cal-controls">
              <div className="cal-toggle" role="group" aria-label="Calendar view">
                <button type="button" className={view === 'month' ? 'active' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}>{t('calendar.month')}</button>
                <button type="button" className={view === 'week' ? 'active' : ''} aria-pressed={view === 'week'} onClick={() => setView('week')}>{t('calendar.week')}</button>
              </div>
              <div className="cal-nav" role="group" aria-label="Calendar date navigation">
                <button type="button" className="cal-btn cal-nav__arrow" aria-label={view === 'month' ? 'Previous month' : 'Previous week'} title={view === 'month' ? 'Previous month' : 'Previous week'} onClick={() => shift(-1)}><ChevronLeft size={17} aria-hidden="true" /></button>
                <span className="month-label" aria-live="polite">{view === 'month' ? monthLabel : `${weekCells[0].toLocaleDateString(language, { month: 'short', day: 'numeric' })} – ${weekCells[6].toLocaleDateString(language, { month: 'short', day: 'numeric' })}`}</span>
                <button type="button" className="cal-btn cal-nav__arrow" aria-label={view === 'month' ? 'Next month' : 'Next week'} title={view === 'month' ? 'Next month' : 'Next week'} onClick={() => shift(1)}><ChevronRight size={17} aria-hidden="true" /></button>
                <button type="button" className="cal-btn cal-today" onClick={() => setRefDate(new Date())}>{t('calendar.today')}</button>
              </div>
            </div>
          )}
        </div>

        {pageTab === 'calendar' ? (
          <>
            {loading ? (
              <div className="cal-loading" aria-live="polite"><span className="spinner-sm" /> {t('common.loading')}</div>
            ) : (
              <>
            {view === 'month' ? (
              <>
                <div className="month-calendar-scroll" role="region" aria-label={monthLabel} tabIndex={0}>
                <div className="month-weekdays">
                  {WEEKDAYS.map((w) => <span key={w}>{t('calendar.' + w)}</span>)}
                </div>
                <div className="month-grid">
                  {monthCells.map((d) => {
                    const k = dayKey(d);
                    const dayPosts = postsByDay[k] || [];
                    const dayNotes = notesByDay[k] || [];
                    const dayEvents = eventsByDay[k] || [];
                    const isOther = d.getMonth() !== refDate.getMonth();
                    const isToday = dayKey(d) === dayKey(new Date());
                    const eventNames = dayEvents.map((event) => event.name).join(', ');
                    return (
                      <div
                        key={d.toISOString()}
                        className={`month-cell ${dayEvents.length ? 'has-calendar-event' : ''} ${isOther ? 'other' : ''} ${isToday ? 'today' : ''}`}
                        role="button" tabIndex={0}
                        aria-label={`${dayLabel(d)}${isToday ? ' (today)' : ''}${eventNames ? `. Events: ${eventNames}` : ''}, ${dayPosts.length} posts, ${dayNotes.length} reminders. Select to add a reminder.`}
                        title={eventNames ? `${dayLabel(d)} — ${eventNames}${dayEvents.some((event) => event.approximate) ? '. Islamic dates are approximate and may vary by local moon sighting.' : ''}` : undefined}
                        onClick={() => openDay(d)}
                        onKeyDown={(event) => openDayFromKeyboard(event, d)}
                      >
                        <div className="month-cell-num">{d.getDate()}</div>
                        {dayEvents.length > 0 && (
                          <div className="month-cell-events" aria-hidden="true">
                            {dayEvents.slice(0, 2).map((event) => (
                              <span key={event.name} className={'cal-event-label cal-event-label--' + event.kind} title={event.name}>{event.name}</span>
                            ))}
                            {dayEvents.length > 2 && <span className="cal-event-label cal-event-label--more">+{dayEvents.length - 2} more</span>}
                          </div>
                        )}
                        <div className="month-cell-posts">
                          {dayPosts.slice(0, 3).map((p) => <PostChip key={p.id} p={p} />)}
                          {dayNotes.slice(0, 2).map((n) => <NoteChip key={n.id} n={n} />)}
                          {dayPosts.length + dayNotes.length > 5 && (
                            <span className="month-more">+{dayPosts.length + dayNotes.length - 5} {t('calendar.more')}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                </div>
              </>
            ) : (
              <div className="week-cal">
                {weekCells.map((d) => {
                  const k = dayKey(d);
                  const dayPosts = postsByDay[k] || [];
                  const dayNotes = notesByDay[k] || [];
                  const dayEvents = eventsByDay[k] || [];
                  const isToday = dayKey(d) === dayKey(new Date());
                  const eventNames = dayEvents.map((event) => event.name).join(', ');
                  return (
                    <div key={d.toISOString()} className={`week-cal-col ${dayEvents.length ? 'has-calendar-event' : ''} ${isToday ? 'today' : ''}`} role="button" tabIndex={0} aria-label={`${dayLabel(d)}${isToday ? ' (today)' : ''}${eventNames ? `. Events: ${eventNames}` : ''}, ${dayPosts.length} posts, ${dayNotes.length} reminders. Select to add a reminder.`} title={eventNames ? `${dayLabel(d)} — ${eventNames}${dayEvents.some((event) => event.approximate) ? '. Islamic dates are approximate and may vary by local moon sighting.' : ''}` : undefined} onClick={() => openDay(d)} onKeyDown={(event) => openDayFromKeyboard(event, d)}>
                      <div className="wc-head">
                        <span className="wc-name">{t('calendar.' + WEEKDAYS[(d.getDay() + 6) % 7])}</span>
                        <span className="wc-date">{d.getDate()}</span>
                      </div>
                      {dayEvents.length > 0 && (
                        <div className="week-cal-events" aria-hidden="true">
                          {dayEvents.slice(0, 2).map((event) => (
                            <span key={event.name} className={'cal-event-label cal-event-label--' + event.kind} title={event.name}>{event.name}</span>
                          ))}
                          {dayEvents.length > 2 && <span className="cal-event-label cal-event-label--more">+{dayEvents.length - 2} more</span>}
                        </div>
                      )}
                      <div className="wc-add">{t('calendar.add')}</div>
                      <div className="wc-posts">
                        {dayPosts.slice(0, 3).map((p) => <PostChip key={p.id} p={p} />)}
                        {dayNotes.slice(0, 2).map((n) => <NoteChip key={n.id} n={n} />)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
          </>
        ) : (
          <NotesView notes={notes} onDelete={deleteNote} onToggle={toggleNoteComplete} onAdd={() => openDay(new Date())} />
        )}
      </div>
      </WorkspaceShell>

      {modal && (
        <div className="qm-overlay" data-lenis-prevent onClick={() => setModal(false)}>
          <div className="qm" ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="qm-date-title" aria-describedby="qm-date-sub" onClick={(e) => e.stopPropagation()}>
            <div className="qm-head">
              <span className="qm-date-tile" aria-hidden="true">
                <span className="qm-date-tile__month">{selDate.toLocaleDateString(language, { month: 'short' })}</span>
                <span className="qm-date-tile__day">{selDate.getDate()}</span>
              </span>
              <div className="qm-head__text">
                <p className="qm-eyebrow">{dayKey(selDate) === dayKey(new Date()) ? 'Today' : 'Plan this day'}</p>
                <h2 id="qm-date-title">{selDate.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h2>
                <p id="qm-date-sub" className="qm-sub">Add a private note, or queue several posts at once.</p>
                {getCalendarEvents(selDate).length > 0 && <div className="cal-event-details" aria-label="Events on this date"><strong>On this day</strong>{getCalendarEvents(selDate).map((event) => <span key={event.name}>{event.name}{event.approximate ? ' · date may vary by moon sighting' : ''}</span>)}</div>}
              </div>
              <button type="button" className="qm-close" aria-label="Close dialog" onClick={() => setModal(false)}><X size={18} aria-hidden="true" /></button>
            </div>

            <div className="qm-tabs" role="tablist" aria-label="Choose what to add">
              {DAY_ACTIONS.map(({ id, icon: Icon, labelKey, hint }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`qm-tab-${id}`}
                  aria-selected={modalTab === id}
                  aria-controls={`qm-panel-${id}`}
                  tabIndex={modalTab === id ? 0 : -1}
                  className={`qm-tab ${modalTab === id ? 'active' : ''}`}
                  onClick={() => setModalTab(id)}
                  onKeyDown={onTabKeyDown}
                >
                  <span className="qm-tab__icon" aria-hidden="true"><Icon size={18} /></span>
                  <span className="qm-tab__text"><strong>{t(labelKey)}</strong><small>{hint}</small></span>
                </button>
              ))}
            </div>

            {modalTab === 'note' && (
              <div className="qm-body" id="qm-panel-note" role="tabpanel" aria-labelledby="qm-tab-note">
                <div className="qm-field">
                  <label htmlFor="planner-note-text" className="qm-field-label">Note</label>
                  <textarea id="planner-note-text" className="qm-textarea" aria-describedby="planner-note-hint" placeholder={t('calendar.notePlaceholder')} value={noteText} onChange={(e) => setNoteText(e.target.value)} />
                  <p id="planner-note-hint" className="qm-hint">Only you can see this. It appears on the calendar for this day.</p>
                </div>

                <div className={`qm-reminder ${notify ? 'is-on' : ''}`}>
                  <div className="qm-reminder__row">
                    <span className="qm-reminder__icon" aria-hidden="true"><Bell size={17} /></span>
                    <div className="qm-reminder__text">
                      <span id="planner-notify-label" className="qm-reminder__title">{t('calendar.notifyMe')}</span>
                      <span id="planner-notify-sub" className="qm-reminder__sub">{t('calendar.notifySub')}</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      className="m-switch qm-reminder-toggle"
                      aria-checked={notify}
                      aria-labelledby="planner-notify-label"
                      aria-describedby="planner-notify-sub"
                      onClick={() => setNotify((value) => !value)}
                    />
                  </div>
                  {notify && (
                    <div className="qm-reminder__time">
                      <label htmlFor="planner-reminder-at" className="qm-field-label">{t('calendar.remindMeAt')}</label>
                      <input id="planner-reminder-at" className="qm-input" type="datetime-local" value={notifyAt} onChange={(e) => setNotifyAt(e.target.value)} />
                    </div>
                  )}
                </div>

                <section className="qm-best" aria-labelledby="qm-best-times-title">
                  <div className="qm-best__head">
                    <h3 id="qm-best-times-title" className="best-times-heading">{t('calendar.bestTimeToPost')}</h3>
                    <p className="qm-hint">Typical engagement peaks. A good starting point for your schedule.</p>
                  </div>
                  <BestTimes />
                </section>
              </div>
            )}

            {modalTab === 'bulk' && (
              <div className="qm-body" id="qm-panel-bulk" role="tabpanel" aria-labelledby="qm-tab-bulk">
                <div className="qm-field">
                  <label htmlFor="planner-bulk-text" className="qm-field-label">{t('calendar.bulkTitle')}</label>
                  <textarea id="planner-bulk-text" className="qm-textarea bulk-area" aria-describedby="planner-bulk-hint" placeholder={t('calendar.bulkPlaceholder')}
                    value={bulkText} onChange={(e) => setBulkText(e.target.value)} />
                  <p id="planner-bulk-hint" className="qm-hint bulk-hint">{t('calendar.bulkHint')}</p>
                </div>
              </div>
            )}

            <div className="qm-actions">
              <button type="button" className="btn btn-outline btn-lg" onClick={() => setModal(false)}>{t('calendar.cancel')}</button>
              {modalTab === 'note' ? (
                <button type="button" className="btn btn-primary btn-lg" onClick={submitNote} disabled={saving}>
                  {saving ? <><span className="spinner-sm" /> {t('common.loading')}</> : <><Save size={16} aria-hidden="true" /> {t('calendar.saveNote')}</>}
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-lg" onClick={submitBulk} disabled={saving}>
                  {saving ? <><span className="spinner-sm" /> {t('common.loading')}</> : <><Zap size={16} aria-hidden="true" /> {t('calendar.queueAll')}</>}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function NotesView({ notes, onDelete, onToggle, onAdd }) {
  const { t, language } = useLanguage();
  const sorted = [...notes].sort((a, b) => {
    if ((a.date || '') < (b.date || '')) return -1;
    if ((a.date || '') > (b.date || '')) return 1;
    return (a.completed ? 1 : 0) - (b.completed ? 1 : 0);
  });
  const pending = sorted.filter((n) => !n.completed).length;
  const fmt = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [year, month, day] = value.split('-').map(Number);
      date.setFullYear(year, month - 1, day);
    }
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' });
  };
  const fmtTime = (value) => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString(language, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  return (
    <section className="notes-view" aria-labelledby="planner-notes-title">
      <header className="notes-head">
        <div>
          <h2 id="planner-notes-title">{t('calendar.notesTitle')}</h2>
          <p className="notes-sub">
            {sorted.length ? <>{t('calendar.totalNotes', { count: sorted.length })} <span aria-hidden="true">&#183;</span> <b>{t('calendar.pendingNotes', { count: pending })}</b>{pending !== sorted.length && <> <span aria-hidden="true">&#183;</span> {t('calendar.completedNotes', { count: sorted.length - pending })}</>}</> : t('calendar.notesSub')}
          </p>
        </div>
        {sorted.length > 0 && <button type="button" className="btn btn-primary notes-add-btn" onClick={onAdd}><Plus size={17} aria-hidden="true" /> {t('calendar.addNote')}</button>}
      </header>
      {sorted.length === 0 ? (
        <div className="notes-empty">
          <span className="ne-ico"><StickyNote size={28} aria-hidden="true" /></span>
          <h3>{t('calendar.noNotes')}</h3>
          <p>{t('calendar.noNotesSub')}</p>
          <button type="button" className="notes-empty__action" onClick={onAdd}><Plus size={16} aria-hidden="true" /> {t('calendar.addNote')}</button>
        </div>
      ) : (
        <ul className="notes-grid">
          {sorted.map((note) => (
            <li key={note.id} className={`note-card ${note.completed ? 'done' : ''}`}>
              <div className="nc-top">
                <span className="nc-date"><CalendarDays size={14} aria-hidden="true" /> {fmt(note.date)}</span>
                {note.notify && <span className={`nc-bell ${note.notified ? 'fired' : ''}`} title={note.notified ? t('calendar.reminderSent') : t('calendar.reminderSet')}><Bell size={15} aria-hidden="true" /><span>{note.notified ? t('calendar.reminderSent') : t('calendar.reminderSet')}</span></span>}
              </div>
              <p className="nc-body">{note.note}</p>
              {note.best_time && <span className="nc-best"><Zap size={14} aria-hidden="true" /> {t('calendar.bestTime', { time: note.best_time })}</span>}
              {note.notify && note.notify_at && <span className="nc-remind"><Bell size={14} aria-hidden="true" /> {t('calendar.reminder', { time: fmtTime(note.notify_at) })}</span>}
              <div className="nc-actions">
                <button type="button" className="nc-btn nc-complete" onClick={() => onToggle(note)}>
                  {note.completed ? <><RotateCcw size={14} aria-hidden="true" /> {t('calendar.reopen')}</> : <><Check size={14} aria-hidden="true" /> {t('calendar.complete')}</>}
                </button>
                <button type="button" className="nc-btn nc-delete" onClick={() => onDelete(note.id)}><Trash2 size={14} aria-hidden="true" /> {t('calendar.deleteNote')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default Calendar;
