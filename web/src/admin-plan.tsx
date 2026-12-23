import type { PersonView } from '../../src/contract';
import { api, send } from './api';
import { useAction } from './ui';
import { PLAN_WORDS, dated } from './words';

// A person's plan in Admin → People, and a plan given with no payment, until a date. A plan paid through Stripe is
// changed in Stripe.

export function PlanLine({ person, onChange }: { person: PersonView; onChange: () => void }) {
  const act = useAction();
  const held = person.plan && person.plan.until > Date.now() ? person.plan : null;
  const grant = (plan: 'pro' | 'free') =>
    act.run(async () => {
      await send(api.admin.users[':id'].plan.$post({ param: { id: person.id }, json: { plan, until: Date.now() + 365 * 86_400_000, note: 'admin' } }));
      onChange();
    });
  return (
    <div class="muted">
      {held ? `${PLAN_WORDS[held.plan]} until ${dated(held.until)} (${held.source === 'stripe' ? 'paid' : held.note || 'given'})` : 'Free'}
      {held?.source !== 'stripe' && (
        <button class="plain" disabled={act.busy} onClick={() => void grant(held ? 'free' : 'pro')}>
          {held ? 'End the grant' : 'Give Pro for a year'}
        </button>
      )}
      {act.error && ` · ${act.error}`}
    </div>
  );
}
