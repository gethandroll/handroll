import { useEffect, useState } from 'preact/hooks';
import { api, send, type ApiError, type Me } from './api';
import { inStoreApp } from './install';
import { Problem, useAction } from './ui';
import { PLAN_WORDS, dated, peopleBeside } from './words';

// The account's plan in Settings, where billing is on: what it allows and what is used, and on the web the way to pay
// for a plan or manage the one paid for, on Stripe's own pages; a plan that was given has nothing to buy or manage. Inside the iOS or Android app it shows the plan
// and no price, button or link to buy, as the stores' rules ask of a companion to a paid web service.

// The checkout a person came back from. It is in the address when Stripe sends them back, and is kept for the tab until its
// plan is here, so that leaving Settings and returning does not offer to sell it again.
const KEY = 'handroll:checkout';
const named = () => new URLSearchParams(location.search).get('checkout');
/** The checkout kept for this tab, after keeping `id` when one is given; '' keeps none. */
function kept(id?: string) {
  try {
    if (id !== undefined) sessionStorage.setItem(KEY, id);
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** `onPlan` reads the account again, once a plan that was just paid for is there. */
export function PlanSection({ me, onPlan }: { me: Me; onPlan: () => Promise<void> }) {
  const act = useAction();
  const recording = useAction();
  const plan = me.plan;
  // Until its plan is here there is nothing to buy.
  const [checkout, setCheckout] = useState(() => named() || kept());
  const record = (id: string) =>
    recording.run(async () => {
      kept(id);
      setCheckout(id);
      try {
        await send(api.billing.returned.$post({ json: { checkout: id } }, { init: { signal: AbortSignal.timeout(20_000) } }));
        await onPlan();
      } catch (e) {
        // 400 or 404: no checkout of theirs. Those, and a person whose plan is here, have nothing to wait for.
        if (plan?.manage === 'checkout' && ![400, 404].includes((e as ApiError).status)) throw e;
      }
      if (named() === id) history.replaceState(history.state, '', location.pathname);
      kept('');
      setCheckout(null);
    });
  useEffect(() => {
    if (checkout) void record(checkout);
  }, []);
  if (!plan) return null;
  const inStore = inStoreApp();
  const waiting = plan.manage === 'checkout' ? checkout : null;
  const go = (request: Promise<{ url: string }>) =>
    act.run(async () => {
      try {
        location.href = (await request).url;
      } catch (e) {
        // They paid already and the plan is not here yet: it is asked for again, with nothing to buy meanwhile.
        const paid = (e as ApiError).body?.error?.checkout;
        if (paid) return void record(paid);
        // They have a plan this page does not know of, as when it was paid for on another device.
        if ((e as ApiError).status === 409) await onPlan();
        throw e;
      }
    });
  return (
    <section aria-labelledby="s-plan">
      <h2 id="s-plan">Your plan</h2>
      <p>
        <strong>{PLAN_WORDS[plan.plan]}</strong>
        {plan.until && (
          <span class="muted">
            {/* A yearly plan may end on this day of next year. */}
            {' · '}
            {plan.cancelled
              ? `Cancelled, ends ${dated(plan.until, plan.until - Date.now() < 300 * 864e5)}`
              : `${plan.renews ? 'renews' : 'until'} ${dated(plan.until)}`}
          </span>
        )}
      </p>
      <p class="muted">
        {plan.limits.apps === null ? `${plan.used.apps} apps, with no limit` : `${plan.used.apps} of ${plan.limits.apps} apps`}. Each can have{' '}
        {peopleBeside(plan.limits.app_members)}.
      </p>
      {plan.refund && <p>We cancelled a payment you made on {dated(plan.refund)} that was not needed. Its refund goes to the card you paid with.</p>}
      {waiting &&
        (recording.error ? (
          <>
            <Problem>We could not add your plan yet. If you paid, do not pay again. Try again in a minute.</Problem>
            <button onClick={() => record(waiting)}>Try again</button>
          </>
        ) : (
          <p class="muted" role="status">
            Adding your plan…
          </p>
        ))}
      {plan.manage && !inStore && !waiting && (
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
      {plan.manage === 'checkout' && !inStore && !waiting && plan.sale.length > 0 && (
        <p class="muted">Plus tax where it applies. You see the total before you pay.</p>
      )}
      <Problem>{act.error}</Problem>
    </section>
  );
}
