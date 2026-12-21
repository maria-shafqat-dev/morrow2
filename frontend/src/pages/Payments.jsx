import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, CircleCheck, CircleX, Clock3, CreditCard, ReceiptText, Search, X } from 'lucide-react';
import WorkspaceShell from '../components/WorkspaceShell';
import api from '../api/axios';
import './Payments.css';

const plans = [
  { id: 'starter', name: 'Starter', price: 'PKR 1,500', credits: '50 credits' },
  { id: 'plus', name: 'Plus', price: 'PKR 4,000', credits: '100 credits' },
  { id: 'enterprise', name: 'Enterprise', price: 'PKR 8,000', credits: '50 credits per account' },
];

export default function Payments({ user, onLogout }) {
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [successOpen, setSuccessOpen] = useState(false);
  const historyRef = useRef(null);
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
  const refreshHistory = () => api.get('/payments/my', { timeout: 30000 }).then(({ data }) => setHistory(data.payments || []));
  useEffect(() => { refreshHistory().catch(() => {}); }, []);
  const paymentCounts = history.reduce((counts, payment) => {
    const status = String(payment.status || 'pending').toLowerCase();
    if (status === 'verified') counts.verified += 1;
    else if (status === 'rejected') counts.rejected += 1;
    else counts.pending += 1;
    return counts;
  }, { pending: 0, verified: 0, rejected: 0 });
  const latestPayment = history[0];
  const submitPayment = async (event) => {
    event.preventDefault(); setBusy(true); setNotice('');
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = Number(form.get('amount_pkr'));
    try {
      const { data } = await api.post('/payments/submit', {
        full_name: form.get('full_name'), email: user?.email || '', plan: plan.name, amount,
        payment_method: form.get('payment_method'), sender_account: form.get('sender_account'),
        tid: form.get('transaction_id'), payment_date: new Date(form.get('payment_datetime')).toISOString(),
        receipt_data: receipt || null, notes: form.get('notes') || null,
      }, { timeout: 60000 });
      setNotice(data.message); formElement.reset(); setReceipt(''); setSuccessOpen(true);
      api.get('/payments/my', { timeout: 30000 }).then(({ data: updated }) => setHistory(updated.payments || [])).catch(() => {});
    } catch (error) {
      const detail = error.response?.data?.detail;
      const message = typeof detail === 'string' ? detail : Array.isArray(detail) ? detail.map((item) => item.msg).filter(Boolean).join('; ') : '';
      setNotice(message
        ? `Payment submission failed (HTTP ${error.response.status}): ${message}`
        : error.response
          ? `Payment submission failed (HTTP ${error.response.status}). ${error.message}`
          : `Payment submission failed: ${error.message || 'Network or CORS error; check the backend URL and browser console.'}`);
    }
    finally { setBusy(false); }
  };

  return (
    <WorkspaceShell user={user} onLogout={onLogout} active="payments">
      <div className="m-payments m-payments--checkout-page">
        <header className="m-payments__hero">
          <div>
            <span className="m-payments__eyebrow">Morrow workspace</span>
            <h1>Payments</h1>
            <p>Choose a credit plan for your workspace.</p>
          </div>
          <span className="m-payments__hero-icon" aria-hidden="true"><CreditCard size={25} /></span>
        </header>

        <section className="payment-overview" aria-labelledby="payment-overview-title">
          <div className="payment-overview__top"><div><span>PAYMENT CENTER</span><h2 id="payment-overview-title">Payment overview</h2><p>Track submitted transactions and verification status.</p></div><button type="button" onClick={() => refreshHistory().catch((error) => setNotice(`Could not refresh payment status: ${error.message}`))}><ReceiptText size={16} /> Refresh</button></div>
          <div className="payment-overview__grid">
            <article className="payment-overview__tile payment-overview__tile--pending"><Clock3 size={18} /><span>Pending</span><strong>{paymentCounts.pending}</strong></article>
            <article className="payment-overview__tile payment-overview__tile--verified"><CircleCheck size={18} /><span>Verified</span><strong>{paymentCounts.verified}</strong></article>
            <article className="payment-overview__tile payment-overview__tile--rejected"><CircleX size={18} /><span>Rejected</span><strong>{paymentCounts.rejected}</strong></article>
            <article className="payment-overview__latest"><span>Latest payment</span>{latestPayment ? <><strong>{latestPayment.plan} · PKR {Number(latestPayment.amount).toLocaleString()}</strong><small>{new Date(latestPayment.created_at || latestPayment.payment_date).toLocaleString()} · {String(latestPayment.status || 'pending').toLowerCase() === 'verified' ? 'Verified' : String(latestPayment.status || 'pending').toLowerCase() === 'rejected' ? 'Rejected' : 'Pending'}</small></> : <><strong>No payments yet</strong><small>Your submitted payment status will appear here.</small></>}</article>
          </div>
        </section>

        <div className="m-payments__checkout">
          <section className="m-payments__card" aria-labelledby="payment-plan-title">
            <div className="m-payments__heading">
              <span className="m-payments__icon"><CreditCard size={20} /></span>
              <div><h2 id="payment-plan-title">Select a plan</h2><p>Choose the credit allowance that fits your workspace.</p></div>
            </div>
            <fieldset className="m-payments__plans">
              <legend className="m-payments__sr-only">Available plans</legend>
              {plans.map((item) => (
                <label key={item.id} className={'m-payments__plan' + (planId === item.id ? ' is-selected' : '')}>
                  <input type="radio" name="payment-plan" value={item.id} checked={planId === item.id} onChange={() => { setPlanId(item.id); setNotice(''); }} />
                  <span className="m-payments__radio" aria-hidden="true" />
                  <span className="m-payments__plan-name"><strong>{item.name}</strong><small>{item.credits}</small></span>
                  <span className="m-payments__plan-price">{item.price}</span>
                </label>
              ))}
            </fieldset>
            <div className="manual-payment manual-payment--left">
              <img src="/easypaisa-qr.png" alt="EasyPaisa QR for Maria Shafqat" />
              <div><strong>EasyPaisa · MARIA SHAFQAT</strong><p>MSISDN ending 7454</p><p>Scan the QR to pay your selected plan.</p></div>
            </div>
          </section>

          <section className="m-payments__card m-payments__summary" aria-labelledby="payment-summary-title">
            <div className="m-payments__heading">
              <span className="m-payments__icon"><ReceiptText size={20} /></span>
              <div><h2 id="payment-summary-title">Payment summary</h2><p>Review your selection.</p></div>
            </div>
            <div className="m-payments__summary-line"><span>Selected plan</span><strong>{plan.name}</strong></div>
            <div className="m-payments__summary-line"><span>Credits</span><strong>{plan.credits}</strong></div>
            <div className="m-payments__total"><span>Amount</span><strong>{plan.price}</strong></div>
            <form className="manual-payment-form" onSubmit={submitPayment}>
              <h3>Submit payment details</h3>
              <label>Plan<select value={planId} onChange={(e) => setPlanId(e.target.value)}>{plans.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.price} — {item.credits}</option>)}</select></label>
              <label>Full name<input name="full_name" autoComplete="name" required /></label>
              <label>Account email<input value={user?.email || ''} readOnly /></label>
              <label>Amount paid (PKR)<input name="amount_pkr" type="number" min="1" step="1" defaultValue={plan.price.replace(/[^\d]/g, '')} required /></label>
              <label>Payment method<select name="payment_method"><option value="easypaisa_qr">EasyPaisa QR</option><option value="bank_transfer">Bank transfer</option></select></label>
              <label>Sender account title / mobile<input name="sender_account" required /></label>
              <label>Transaction ID / TID / reference<input name="transaction_id" required /></label>
              <label>Payment date & time<input name="payment_datetime" type="datetime-local" required /></label>
              <label>Receipt screenshot (optional)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={async (e) => { const f=e.target.files?.[0]; if (!f) return; if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(f.type)){setNotice('Receipt must be a JPG, PNG, WebP, or PDF file.');e.target.value='';return;} if(f.size>5*1024*1024){setNotice('Receipt must be 5 MB or smaller.');e.target.value='';return;} setReceipt(await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);})); }} /></label>
              <label>Notes (optional)<textarea name="notes" rows="3" /></label>
              <button className="m-payments__action" disabled={busy}>{busy ? 'Submitting…' : 'Submit Payment for Verification'}</button>
              {notice && <p className="m-payments__notice" role="status">{notice}</p>}
            </form>
          </section>
        </div>
        <section className="m-payments__card payment-history" ref={historyRef} aria-labelledby="payment-history-title">
              <div className="payment-history__heading"><h3 id="payment-history-title">My Payment History</h3><button type="button" onClick={() => refreshHistory().catch((error) => setNotice(`Could not refresh payment history: ${error.message}`))}>Refresh status</button></div>
              <div className="payment-history__table-wrap"><table><thead><tr><th>Name</th><th>Plan / Credits</th><th>Amount (PKR)</th><th>TID / Reference</th><th>Date</th><th>Status</th></tr></thead><tbody>
                {history.map((item) => {
                  const state = String(item.status || 'pending').toLowerCase();
                  const planInfo = plans.find((entry) => entry.name === item.plan);
                  const label = state === 'verified' ? 'Verified' : state === 'rejected' ? 'Rejected' : 'Pending';
                  return <tr key={item.id} className={`payment-history__row payment-history__row--${state}`}><td>{item.full_name}</td><td>{item.plan} · {planInfo?.credits || ''}</td><td>{Number(item.amount).toLocaleString()}</td><td>{item.tid}</td><td>{item.payment_date ? new Date(item.payment_date).toLocaleString() : '—'}</td><td><span className={`payment-status payment-status--${state}`}>{label}</span></td></tr>;
                })}
                {!history.length && <tr><td colSpan="6" className="payment-history__empty">No payments submitted yet.</td></tr>}
              </tbody></table></div>
        </section>
      </div>
      {successOpen && <div className="payment-success-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSuccessOpen(false); }}><section className="payment-success-modal" role="dialog" aria-modal="true" aria-labelledby="payment-success-title"><button className="payment-success-close" type="button" aria-label="Close" onClick={() => setSuccessOpen(false)}><X size={20} /></button><span className="payment-success-check"><Check size={36} strokeWidth={3} /></span><h2 id="payment-success-title">Payment Submitted Successfully</h2><p>Waiting for Verification</p><button className="m-payments__action" type="button" onClick={() => { setSuccessOpen(false); historyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Close and view payment history</button></section></div>}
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

