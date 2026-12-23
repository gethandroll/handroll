import { api, send, type Me } from './api';
import { inStoreApp } from './install';
import { Problem, useAction } from './ui';
import { PLAN_WORDS, dated, peopleBeside } from './words';

// The account's plan in Settings, where billing is on: what it allows and what is used, and on the web the way to pay
// for a plan or manage the one paid for, on Stripe's own pages; a plan that was given has nothing to buy or manage. Inside the iOS or Android app it shows the plan
// and no price, button or link to buy, as the stores' rules ask of a companion to a paid web service.

export function PlanSection({ me }: { me: Me }) {
  const act = useAction();
  const plan = me.plan;
  if (!plan) return null;
  const inStore = inStoreApp();
  const go = (request: Promise<{ url: string }>) => act.run(async () => void (location.href = (await request).url));
  return (
    <section aria-labelledby="s-plan">
      <h2 id="s-plan">Your plan</h2>
      <p>
        <strong>{PLAN_WORDS[plan.plan]}</strong>
        {plan.until && <span class="muted"> · until {dated(plan.until)}</span>}
      </p>
      <p class="muted">
        {plan.used.apps} of {plan.limits.apps} apps. Each can have {peopleBeside(plan.limits.app_members)}.
      </p>
      {plan.manage && !inStore && (
        <div class="row">
          {plan.manage === 'portal' ? (
            <button disabled={act.busy} onClick={() => go(send(api.billing.portal.$post()))}>
              Manage billing
            </button>
          ) : (
            plan.sale.map(({ plan: p, interval, amount }) => (
              <button key={p + interval} disabled={act.busy} onClick={() => go(send(api.billing.checkout.$post({ json: { plan: p, interval } })))}>
                {PLAN_WORDS[p]}, {amount} a {interval}
              </button>
            ))
          )}
        </div>
      )}
      {plan.manage === 'checkout' && !inStore && plan.sale.length > 0 && <p class="muted">Plus tax where it applies. You see the total before you pay.</p>}
      <Problem>{act.error}</Problem>
    </section>
  );
}
