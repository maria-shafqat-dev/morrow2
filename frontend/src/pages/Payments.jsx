import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, CircleCheck, CircleX, Clock3, CreditCard, ReceiptText, Search } from 'lucide-react';
import WorkspaceShell from '../components/WorkspaceShell';
import './Payments.css';

const plans = [
  { id: 'starter', name: 'Starter', price: 'PKR 1,500', credits: '50 credits', link: import.meta.env.VITE_STRIPE_STARTER_LINK },
  { id: 'plus', name: 'Plus', price: 'PKR 4,000', credits: '150 credits', link: import.meta.env.VITE_STRIPE_PLUS_LINK },
  { id: 'enterprise', name: 'Enterprise', price: 'PKR 8,000', credits: '500+ credits', link: import.meta.env.VITE_STRIPE_ENTERPRISE_LINK },
];

export default function Payments({ user, onLogout }) {
  const [notice, setNotice] = useState('');
  const [searchParams] = useSearchParams();
  const requestedPlan = searchParams.get('plan');
  const [planId, setPlanId] = useState(() => plans.some((item) => item.id === requestedPlan) ? requestedPlan : 'starter');
  useEffect(() => {
    if (plans.some((item) => item.id === requestedPlan)) {
      setPlanId(requestedPlan);
      setNotice('');
    }
  }, [requestedPlan]);

  const plan = plans.find((item) => item.id === planId);
  const continueToCheckout = () => {
    window.location.assign('https://www.kelviq.com/checkout/cs_HkFqunrqzQUn0LNpjySNT3u5FAQsv8Fh0sm7WDAn7bgnr/');
  };

  return (
    <WorkspaceShell user={user} onLogout={onLogout} active="payments">
      <div className="m-payments m-payments--checkout-page">
        <header className="m-payments__hero">
          <div>
            <span className="m-payments__eyebrow">Morrow workspace</span>
            <h1>Payments</h1>
            <p>Choose the plan that fits your workspace.</p>
          </div>
          <span className="m-payments__hero-icon" aria-hidden="true"><CreditCard size={25} /></span>
        </header>

        <div className="m-payments__checkout">
          <section className="m-payments__card" aria-labelledby="payment-plan-title">
            <div className="m-payments__heading">
              <span className="m-payments__icon"><CreditCard size={20} /></span>
              <div><h2 id="payment-plan-title">Select a plan</h2><p>Choose a 30 day credit allowance.</p></div>
            </div>
            <fieldset className="m-payments__plans">
              <legend className="m-payments__sr-only">Available plans</legend>
              {plans.map((item) => (
                <label key={item.id} className={'m-payments__plan' + (planId === item.id ? ' is-selected' : '')}>
                  <input type="radio" name="payment-plan" value={item.id} checked={planId === item.id} onChange={() => { setPlanId(item.id); setNotice(''); }} />
                  <span className="m-payments__radio" aria-hidden="true" />
                  <span className="m-payments__plan-name"><strong>{item.name}</strong><small>{item.credits}</small></span>
                  <span className="m-payments__plan-price">{item.price}<small> / 30 days</small></span>
                </label>
              ))}
            </fieldset>
          </section>

          <section className="m-payments__card m-payments__summary" aria-labelledby="payment-summary-title">
            <div className="m-payments__heading">
              <span className="m-payments__icon"><ReceiptText size={20} /></span>
              <div><h2 id="payment-summary-title">Payment summary</h2><p>Review your selection.</p></div>
            </div>
            <div className="m-payments__summary-line"><span>Selected plan</span><strong>{plan.name}</strong></div>
            <div className="m-payments__summary-line"><span>Credits</span><strong>{plan.credits}</strong></div>
            <div className="m-payments__total"><span>Amount</span><strong>{plan.price}</strong></div>
            <div className="m-payments__method">
              <CreditCard size={19} aria-hidden="true" />
              <div><strong>Card payment</strong><p>Enter your card and contact details on the Kelviq checkout page.</p></div>
            </div>
            <button className="m-payments__action" type="button" onClick={continueToCheckout}>
              Continue to payment <ArrowRight size={17} aria-hidden="true" />
            </button>
            {notice && <p className="m-payments__notice" role="status">{notice}</p>}
          </section>
        </div>
      </div>
    </WorkspaceShell>
  );
}

const statuses = [
  { name: 'Paid', icon: CircleCheck },
  { name: 'Pending', icon: Clock3 },
  { name: 'Cancelled', icon: CircleX },
];

export function PaymentRecords({ records = [] }) {
  const [status, setStatus] = useState('All');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => records.filter((record) => {
    const matchesStatus = status === 'All' || record.status === status;
    const matchesQuery = String(record.customer || '').toLowerCase().includes(query.trim().toLowerCase());
    return matchesStatus && matchesQuery;
  }), [records, status, query]);

  return (
    <section className="m-payments m-payments__card m-payments__records" aria-labelledby="payment-records-title">
      <div className="m-payments__heading">
        <span className="m-payments__icon"><ReceiptText size={20} /></span>
        <div><h2 id="payment-records-title">Customer payments</h2><p>Review payment activity and customer statuses.</p></div>
      </div>
      <div className="m-payments__stats">
        {statuses.map(({ name, icon: Icon }) => (
          <button key={name} type="button" className={'m-payments__stat m-payments__stat--' + name.toLowerCase()} onClick={() => setStatus(status === name ? 'All' : name)} aria-pressed={status === name}>
            <span className="m-payments__stat-icon"><Icon size={19} aria-hidden="true" /></span>
            <span><small>{name}</small><strong>{records.filter((record) => record.status === name).length}</strong></span>
          </button>
        ))}
      </div>
      <div className="m-payments__filters">
        <label className="m-payments__search"><Search size={17} aria-hidden="true" /><input aria-label="Search customers" placeholder="Search customers" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <select aria-label="Filter by payment status" value={status} onChange={(e) => setStatus(e.target.value)}>
          {['All', 'Pending', 'Paid', 'Cancelled'].map((item) => <option key={item} value={item}>{item === 'All' ? 'All statuses' : item}</option>)}
        </select>
      </div>
      <div className="m-payments__table-wrap">
        <table>
          <thead><tr><th>Customer</th><th>Plan</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead>
          <tbody>
            {filtered.map((record) => (
              <tr key={record.id}>
                <td>{record.customer}</td><td>{record.plan}</td><td>{record.amount}</td><td>{record.date}</td>
                <td><span className={'m-payments__status m-payments__status--' + String(record.status).toLowerCase()}>{record.status}</span></td>
              </tr>
            ))}
            {!filtered.length && <tr><td className="m-payments__empty" colSpan={5}>
              <ReceiptText size={22} aria-hidden="true" />
              <strong>{records.length ? 'No matching payments' : 'No payment records yet'}</strong>
              <span>{records.length ? 'Try another search or status.' : 'Payment activity will appear here when transaction records are connected.'}</span>
            </td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

