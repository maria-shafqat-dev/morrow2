import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Building2, Check, CircleUserRound, Mail, Sparkles, X, Zap } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

// Freemium token paywall — Static: Free / Standard / Premium.
// Checkout is NOT wired yet. Morrow is in development mode, so clicking an
// upgrade button shows a professional "contact us for manual activation"
// message instead of a broken payment link.
const ADMIN_EMAIL = 'meveryx@gmail.com';

const PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    summary: 'A focused start for solo creators.',
    icon: CircleUserRound,
    price: '1,200 PKR',
    per: '1,000 – 1,500 PKR · 30 days',
    tokens: '50 credits',
    features: [
      '50 AI content & image generation credits',
      'Multi-platform caption studio (Instagram, LinkedIn, FB)',
      'Scheduled & calendar post planning',
      'Live platform post previews',
      'Standard AI generation speed',
    ],
  },
  {
    id: 'plus',
    name: 'Plus',
    summary: 'More room to grow your brand.',
    icon: Sparkles,
    price: '2,800 PKR',
    per: '2,000 – 4,000 PKR · 30 days',
    tokens: '150 credits',
    featured: true,
    features: [
      '150 AI content & image generation credits',
      'Everything in Starter plan',
      'Brand voice presets & tone customization',
      'Automated recurring post scheduler',
      'Competitive hashtag & trend analysis',
      'Priority queue & faster processing',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    summary: 'Flexible support for growing teams.',
    icon: Building2,
    price: '6,500 PKR',
    per: 'Starting 6,000+ PKR · Custom tailored',
    tokens: '500+ credits',
    features: [
      '500+ credits / Custom monthly allotment',
      'Everything in Plus plan',
      'Multi-brand workspaces & team collaboration',
      'Custom fine-tuned AI prompts & API access',
      'Dedicated Account Manager & SLA guarantee',
      '24/7 priority VIP assistance',
    ],
  },
];

// Legacy plan ids map onto the current tiers.
const isCurrentPlan = (planId, userPlan) => userPlan === planId
  || (planId === 'starter' && userPlan === 'standard')
  || (planId === 'plus' && userPlan === 'premium')
  || (planId === 'enterprise' && (userPlan === 'pro' || userPlan === 'enterprise'));

const splitPrice = (price) => {
  const [amount, ...rest] = price.split(' ');
  return { amount, currency: rest.join(' ') };
};

function getCurrentUser() {
  try {
    const raw = localStorage.getItem('brandora_user');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function PricingModal() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(getCurrentUser);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    const syncUser = () => setUser(getCurrentUser());
    const onRequired = (e) => {
      setUser(getCurrentUser());
      setOpen(true);
      if (e?.detail?.planId) {
        const found = PLANS.find((p) => p.id === e.detail.planId);
        if (found) setSelectedPlan(found);
      }
    };
    window.addEventListener('brandora:upgrade-required', onRequired);
    window.addEventListener('brandora:tokens-updated', syncUser);
    window.addEventListener('storage', syncUser);
    return () => {
      window.removeEventListener('brandora:upgrade-required', onRequired);
      window.removeEventListener('brandora:tokens-updated', syncUser);
      window.removeEventListener('storage', syncUser);
    };
  }, []);

  // Dialog behaviour: focus the close button, trap Tab, close on Escape,
  // and hand focus back to whatever opened the dialog.
  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = dialogRef.current.querySelectorAll('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])');
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previousFocus?.focus?.();
    };
  }, [open]);

  // Keep focus inside when switching between the plan list and the contact panel.
  useEffect(() => { if (open) closeRef.current?.focus(); }, [selectedPlan, open]);

  if (!open) return null;

  const ContactIcon = selectedPlan?.icon || Sparkles;
  const userPlan = (user?.plan || 'trial').toLowerCase();
  const currentPlan = PLANS.find((plan) => isCurrentPlan(plan.id, userPlan));
  const hasAccount = Boolean(user && (user.email || user.username));
  const creditBalance = user?.is_unlimited
    ? t('nav.creditsUnlimited')
    : typeof user?.free_tokens === 'number' ? t('nav.credits', { count: user.free_tokens }) : null;

  const mailto = `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(
    `Morrow ${selectedPlan?.name || 'Plan'} Activation Request (${selectedPlan?.tokens || ''})`
  )}&body=${encodeURIComponent(
    `Hello Morrow team,\n\nI would like to activate the ${selectedPlan?.name} plan (${selectedPlan?.tokens} for ${selectedPlan?.price}).\nMy registered account email is: ${user?.email || ''}\n\nThank you!`
  )}`;

  return (
    <div className="upgrade-modal-overlay" data-lenis-prevent onClick={() => setOpen(false)}>
      <div
        ref={dialogRef}
        className="pricing-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={selectedPlan ? 'pricing-contact-title' : 'pricing-title'}
        aria-describedby={selectedPlan ? undefined : 'pricing-sub'}
      >
        <button ref={closeRef} type="button" className="pricing-close" aria-label="Close plans" onClick={() => setOpen(false)}>
          <X size={18} aria-hidden="true" />
        </button>
        {selectedPlan ? (
          <div className="pricing-contact" style={{ '--tier-color': `var(--tier-${selectedPlan.id})`, '--tier-text': `var(--tier-${selectedPlan.id}-text)` }}>
            <div className="pricing-contact-icon"><ContactIcon size={27} aria-hidden="true" /></div>
            <span className="pricing-contact-plan">{selectedPlan.name} · {selectedPlan.price} · {selectedPlan.tokens}</span>
            <h3 className="pricing-contact-title" id="pricing-contact-title">Development Mode</h3>
            <p className="pricing-contact-msg">
              Morrow is currently in development mode. To activate your <strong>{selectedPlan.name}</strong> plan ({selectedPlan.tokens} for {selectedPlan.price}), please contact us at <a className="pricing-contact-email" href={mailto}>{ADMIN_EMAIL}</a> and our team will manually upgrade your account.
            </p>
            <div className="pricing-contact-actions">
              <a className="btn btn-primary btn-lg" href={mailto}><Mail size={17} aria-hidden="true" /> Contact our team</a>
              <button type="button" className="btn btn-outline btn-lg" onClick={() => setSelectedPlan(null)}><ArrowLeft size={17} aria-hidden="true" /> Back to plans</button>
            </div>
          </div>
        ) : (
          <>
            <header className="pricing-header">
              <span className="pricing-heading-mark" aria-hidden="true"><Sparkles size={20} /></span>
              <div className="pricing-heading-copy">
                <p className="pricing-eyebrow">Plans &amp; billing</p>
                <h3 className="pricing-title" id="pricing-title">Choose your plan</h3>
                <p className="pricing-sub" id="pricing-sub">Pick the amount of creative room that fits your workflow. You can top up at any time.</p>
                <div className="pricing-meta">
                  <div className="pricing-credit-explainer">
                    <Zap size={15} aria-hidden="true" />
                    <span><strong>How credits work:</strong> each AI caption, image, or analysis uses 1 credit. Unused credits stay on your balance.</span>
                  </div>
                  {hasAccount && (currentPlan || creditBalance) && (
                    <div className="pricing-status" aria-label="Your current billing status">
                      <span className="pricing-status__plan">Current plan: <strong>{currentPlan ? currentPlan.name : 'Free trial'}</strong></span>
                      {creditBalance && <span className="pricing-status__credits"><Zap size={13} aria-hidden="true" /> {creditBalance}</span>}
                    </div>
                  )}
                </div>
              </div>
            </header>
            <div className="pricing-content">
              <ul className="pricing-grid" aria-label="Plans">
                {PLANS.map((plan) => {
                  const isCurrent = isCurrentPlan(plan.id, userPlan);
                  const PlanIcon = plan.icon;
                  const { amount, currency } = splitPrice(plan.price);
                  return (
                    <li
                      key={plan.id}
                      className={`pricing-card pricing-card--${plan.id} ${plan.featured ? 'pricing-featured' : ''} ${isCurrent ? 'pricing-current' : ''}`}
                    >
                      {(plan.featured || isCurrent) && (
                        <div className="pricing-tags">
                          {plan.featured && <span className="pricing-ribbon"><Sparkles size={12} aria-hidden="true" /> Most popular</span>}
                          {isCurrent && <span className="pricing-current-tag"><Check size={12} aria-hidden="true" /> Current plan</span>}
                        </div>
                      )}
                      <div className="pricing-plan-heading">
                        <span className="pricing-plan-icon" aria-hidden="true"><PlanIcon size={20} /></span>
                        <div>
                          <h4 className="pricing-name" id={`pricing-name-${plan.id}`}>{plan.name}</h4>
                          <p>{plan.summary}</p>
                        </div>
                      </div>
                      <div className="pricing-price-block">
                        <p className="pricing-price"><span className="pricing-price__amount">{amount}</span> <span className="pricing-price__currency">{currency}</span></p>
                        <p className="pricing-per">{plan.per}</p>
                      </div>
                      <p className="pricing-tokens"><Zap size={14} aria-hidden="true" /> {plan.tokens}</p>
                      <ul className="pricing-feats">
                        {plan.features.map((feature) => (
                          <li key={feature}><span className="pricing-feature-check" aria-hidden="true"><Check size={12} strokeWidth={3} /></span><span>{feature}</span></li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        className={`btn btn-lg pricing-choose ${plan.featured ? 'pricing-choose--featured' : ''} ${isCurrent ? 'pricing-choose--current' : ''}`}
                        aria-label={isCurrent ? `Extend credits on your ${plan.name} plan` : `Choose the ${plan.name} plan`}
                        onClick={() => setSelectedPlan(plan)}
                      >
                        {isCurrent ? 'Extend credits' : `Choose ${plan.name}`}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="pricing-note"><span aria-hidden="true"><Check size={13} strokeWidth={3} /></span>You keep any unused credits. Upgrading adds to your balance.</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
