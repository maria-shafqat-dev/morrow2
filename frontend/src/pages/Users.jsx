import { useMemo, useState } from 'react';
import { Search, UsersRound, UserRound } from 'lucide-react';
import './Users.css';

export default function UsersDirectory({ users = [] }) {
  const [query, setQuery] = useState('');
  const [plan, setPlan] = useState('All');
  const filtered = useMemo(() => users.filter((person) => {
    const text = [person.username, person.name, person.email, person.business_name].filter(Boolean).join(' ').toLowerCase();
    return text.includes(query.trim().toLowerCase()) && (plan === 'All' || String(person.plan || 'Free').toLowerCase() === plan.toLowerCase());
  }), [users, query, plan]);

  return (
    <div className="m-page m-users">
      <header className="m-users__hero">
        <div><span>Morrow workspace</span><h1>Users</h1><p>Browse the Morrow customer directory.</p></div>
        <span className="m-users__hero-icon" aria-hidden="true"><UsersRound size={23} /></span>
      </header>
      <section className="m-users__card" aria-labelledby="users-title">
        <div className="m-users__heading">
          <span className="m-users__icon" aria-hidden="true"><UsersRound size={20} /></span>
          <div><h2 id="users-title">User directory</h2><p>{users.length} users</p></div>
        </div>
        <div className="m-users__filters">
          <label className="m-users__search"><Search size={17} aria-hidden="true" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email or business" aria-label="Search users" /></label>
          <select value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Filter by plan">
            {['All', 'Free', 'Starter', 'Plus', 'Enterprise'].map((item) => <option key={item} value={item}>{item === 'All' ? 'All plans' : item}</option>)}
          </select>
        </div>
        <div className="m-users__table">
          <table>
            <thead><tr><th>User</th><th>Business</th><th>Plan</th><th>Status</th></tr></thead>
            <tbody>
              {filtered.map((person) => (
                <tr key={person.id || person.email}>
                  <td><div className="m-users__person"><span className="m-users__avatar" aria-hidden="true">{(person.username || person.name || person.email || '?').charAt(0).toUpperCase()}</span><span><strong>{person.username || person.name || 'Unnamed user'}</strong><small>{person.email}</small></span></div></td>
                  <td>{person.business_name || '—'}</td>
                  <td>{person.plan || 'Free'}</td>
                  <td><span className="m-users__status">{person.status || '—'}</span></td>
                </tr>
              ))}
              {!filtered.length && <tr><td className="m-users__empty" colSpan={4}><UserRound size={22} aria-hidden="true" /><strong>{users.length ? 'No matching users' : 'Directory data is not connected yet'}</strong><span>{users.length ? 'Try a different search or plan.' : 'User records will appear here when the directory is connected.'}</span></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
