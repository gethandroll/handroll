import { BILLING_INTERVALS, CoreError, LIMITS, PAID_PLANS, PLANS, type HeldPlan, type PlanKey, type PlansCore, type PlanView } from '../contract';
import { crossing, directory, owned } from './db';
import { wakeAll } from './idle';
import { billingOn, lockedSql, planSql } from './plan-sql';
import { asAdmin, isAdmin } from './users';

// Which plan an account is on, and what that allows. One table, `plans`, holds at most one row per account: a Stripe
// subscription (src/core/billing.ts) and an admin's grant write the same row, so a lapse, a grant running out and a
// cancel at the period's end all come down to `until` passing, and nothing needs a job to notice. With billing off,
// as on every Handroll that has not set BILLING to "on", no plan applies and every limit is the one in LIMITS.

/** Accounts that exist when billing is first turned on hold the larger plan at no charge until then: noon UTC, so that it is the same day in the United States. */
export const FOUNDING_UNTIL = Date.UTC(2028, 0, 5, 12);

type Row = {
  plan: PlanKey;
  until: number;
  source: 'stripe' | 'grant';
  note: string;
  customer: string | null;
  subscription: string | null;
  refund: number | null;
  paid_until: number | null;
  cancel_at: number | null;
  renews: number | null;
};

const isPlan = (v: unknown): v is PlanKey => typeof v === 'string' && Object.hasOwn(PLANS, v);

type Held = Pick<Row, 'source' | 'subscription' | 'until' | 'paid_until'> | null;
const over = (r: Held) => r?.source === 'stripe' && !r.subscription && r.until > Date.now();
/** Whether the subscription is over and days it was paid for are left. A new one would take their place, so there is none to buy. */
export const paidAhead = (r: Held) => over(r) && (r!.paid_until ?? 0) > Date.now();
/** Whether it is over and only the grace days are left: its owner may buy again at once. */
export const ending = (r: Held) => over(r) && !paidAhead(r);

async function row(env: Env, owner: string) {
  return owned(env, owner)
    .prepare('SELECT plan, until, source, note, customer, subscription, refund, paid_until, cancel_at, renews FROM plans WHERE owner = ?')
    .bind(owner)
    .first<Row>();
}

/**
 * STRIPE_PRICES: `<plan>:<interval>` to the amount people read and a list of Stripe price ids. The first id is what a
 * new subscription buys. After a change of price the old id stays in the list, since the people who bought at it renew
 * at it. An entry with no amount still renews, and Settings does not offer it.
 */
export function prices(env: Env): Record<string, { amount?: string; ids: string[] }> {
  try {
    const parsed = JSON.parse(env.STRIPE_PRICES || '{}') as Record<string, { amount?: string; ids: string[] } | null> | null;
    return Object.fromEntries(Object.entries(parsed ?? {}).flatMap(([key, p]) => (Array.isArray(p?.ids) ? [[key, p]] : [])));
  } catch {
    return {};
  }
}

/** A `plans` row in the admin's words: see `HeldPlan`. */
export function heldPlan(row: { plan: PlanKey; until: number; source: 'stripe' | 'grant'; note: string; subscription: string | null } | null): HeldPlan {
  // One nobody has paid for past its grace days still exists at Stripe, and `grant` refuses.
  if (!row || row.plan === 'free' || row.until <= Date.now()) return { says: 'Free', can: row?.subscription ? null : 'give' };
  const until = new Date(row.until).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  const paid = row.source === 'stripe';
  return { says: `${{ hobby: 'Hobby', pro: 'Pro' }[row.plan]} until ${until} (${paid ? 'paid' : row.note || 'given'})`, can: paid ? null : 'end' };
}

const paying = () => new CoreError(409, 'conflict', 'This account has a subscription at Stripe. Change or cancel it there first.');
/** Why an admin may neither give this account a plan nor end the one it has, or null: it pays, or has days left that it paid for. */
function kept(r: Row | null): CoreError | null {
  if (r?.subscription) return paying();
  if (paidAhead(r)) return new CoreError(409, 'conflict', 'This account has days left that it paid for. Give it a plan when they are over.');
  return null;
}

export const plans: PlansCore = {
  async start(env, now) {
    if (!billingOn(env)) return 0;
    // One transaction, so the row and the grants are written together or not at all, and a second tick finds the row.
    // A shorter grant given before is made as long as everyone's.
    const [given] = await crossing(env, 'plans.start').batch([
      crossing(env, 'plans.start')
        .prepare(
          `INSERT INTO plans (owner, plan, until, source, note, updated)
             SELECT id, 'pro', ?1, 'grant', 'beta', ?2 FROM users WHERE removed IS NULL AND NOT EXISTS (SELECT 1 FROM billing_start)
           ON CONFLICT (owner) DO UPDATE SET plan = excluded.plan, until = excluded.until, source = 'grant', note = excluded.note, updated = excluded.updated
             WHERE plans.subscription IS NULL AND plans.until < excluded.until`,
        )
        .bind(FOUNDING_UNTIL, now),
      crossing(env, 'plans.start').prepare('INSERT OR IGNORE INTO billing_start (id, at) VALUES (1, ?)').bind(now),
    ]);
    return given!.meta.changes;
  },

  async effective(env, owner) {
    if (!billingOn(env)) return null;
    const plan = await owned(env, owner)
      .prepare(`SELECT ${planSql('?1', '?2')} AS plan`)
      .bind(owner, Date.now())
      .first<string>('plan');
    return isPlan(plan) ? plan : 'free';
  },

  async limits(env, owner) {
    const plan = await plans.effective(env, owner);
    if (plan === null) return { plan, apps: LIMITS.user_apps, app_members: LIMITS.app_members, file_bytes: LIMITS.user_file_bytes, exported_apps: true };
    return { plan, ...PLANS[plan] };
  },

  async view(env, owner) {
    if (!billingOn(env)) return null;
    const now = Date.now();
    const [r, plan, admin] = await Promise.all([row(env, owner), plans.effective(env, owner), isAdmin(env, owner)]);
    if (plan === null) return null;
    const apps = await owned(env, owner).prepare('SELECT COUNT(*) AS n FROM apps WHERE owner = ? AND deleted IS NULL').bind(owner).first<number>('n');
    const held = r && r.until > now ? r : null;
    const paid = held?.source === 'stripe' ? held : null;
    const ahead = !!paid?.paid_until && paid.paid_until > now;
    const priced = prices(env);
    return {
      plan,
      // Stripe's dates, and not the later one when the plan stops here, unless that is all there is left.
      until: paid?.cancel_at ?? (ahead ? paid!.paid_until : (held?.until ?? null)),
      cancelled: !!paid?.cancel_at,
      renews: ahead && !!paid?.renews,
      source: held?.source ?? null,
      limits: { apps: admin ? null : PLANS[plan].apps, app_members: PLANS[plan].app_members },
      used: { apps: apps ?? 0 },
      manage: r?.subscription ? 'portal' : plan === 'free' || ending(r) ? 'checkout' : null,
      refund: r?.refund && r.refund > now - 30 * 86_400_000 ? r.refund : null,
      sale: PAID_PLANS.flatMap((p) =>
        BILLING_INTERVALS.flatMap((interval) => {
          const amount = priced[`${p}:${interval}`]?.amount;
          return amount ? [{ plan: p, interval, amount }] : [];
        }),
      ),
    } satisfies PlanView;
  },

  async locked(env, owner, appId) {
    if (!billingOn(env)) return false;
    const locked = await crossing(env, 'plans.locked')
      .prepare(`SELECT ${lockedSql('a', '?3')} AS locked FROM apps a WHERE a.id = ?1 AND a.owner = ?2 AND a.deleted IS NULL`)
      .bind(appId, owner, Date.now())
      .first<number>('locked');
    return locked === 1;
  },

  async grant(env, session, owner, input) {
    await asAdmin(env, session);
    const { plan, until, note = '' } = input;
    if (!isPlan(plan)) throw new CoreError(422, 'invalid', `plan is one of ${Object.keys(PLANS).join(', ')}`, { field: 'plan' });
    if (plan !== 'free' && !(typeof until === 'number' && Number.isInteger(until) && until > Date.now()))
      throw new CoreError(422, 'invalid', 'until is a time in the future, in unix milliseconds', { field: 'until' });
    if (typeof note !== 'string' || note.length > 200) throw new CoreError(422, 'invalid', 'note is text of at most 200 characters', { field: 'note' });
    const db = owned(env, owner);
    const exists = await directory(env).prepare('SELECT 1 FROM users WHERE id = ? AND removed IS NULL').bind(owner).first();
    if (!exists) throw new CoreError(404, 'not_found', 'No such account');
    const now = Date.now();
    const paid = kept(await row(env, owner));
    if (paid) throw paid;
    if (plan === 'free') {
      // The Stripe customer stays, so a person who pays later keeps one customer at Stripe.
      await db.prepare("UPDATE plans SET until = ?2, updated = ?2 WHERE owner = ?1 AND source = 'grant'").bind(owner, now).run();
      // Answered from what is there now: a payment may have landed meanwhile, and the grace days of a paid plan stay.
      const left = await row(env, owner);
      const paid = kept(left);
      if (paid) throw paid;
      return heldPlan(left);
    }
    // Again in the write: a payment may land between the read and here, and a subscription is never written over.
    const [written] = await db.batch([
      db
        .prepare(
          `INSERT INTO plans (owner, plan, until, source, note, updated) VALUES (?1, ?2, ?3, 'grant', ?4, ?5)
           ON CONFLICT (owner) DO UPDATE SET plan = excluded.plan, until = excluded.until, source = 'grant',
             note = excluded.note, updated = excluded.updated
             WHERE plans.subscription IS NULL AND NOT (plans.source = 'stripe' AND plans.until > ?5 AND COALESCE(plans.paid_until, 0) > ?5)`,
        )
        .bind(owner, plan, until, note, now),
      ...wakeAll(db, owner),
    ]);
    if (!written!.meta.changes) throw kept(await row(env, owner)) ?? paying();
    return heldPlan({ plan, until: until as number, source: 'grant', note, subscription: null });
  },
};
