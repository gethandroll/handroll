import Stripe from 'stripe';
import { BILLING_INTERVALS, CoreError, PAID_PLANS, type BillingCore, type BillingInterval, type Owner, type PaidPlan } from '../contract';
import { originOf } from './auth';
import { directory, owned } from './db';
import { wakeAll } from './idle';
import { billingOn } from './plan-sql';
import { plans, prices } from './plans';
import { superHost } from '../host';

// Paying for a plan, through Stripe's hosted Checkout and billing portal: Handroll draws no payment screen, keeps no
// card and no email address, only Stripe's ids for the customer and the subscription.
//
// The webhook is the only thing that writes a paid plan, and it never trusts an event's body for state: it takes the
// subscription's id from the event, reads the subscription from Stripe, and writes the owner's `plans` row from that.
// So events delivered out of order, or twice, end the same, with no log of events and no ordering to keep.

/** The Stripe API version this code is written against. Pinned, so a change at Stripe's end changes nothing here. */
const API_VERSION = '2026-11-18.endive';

/** The statuses no subscription comes back from. In every other one it exists at Stripe and may still charge, paid or not. */
const ENDED = new Set(['canceled', 'incomplete_expired']);

const DAY_MS = 86_400_000;

function stripe(env: Env) {
  if (!env.STRIPE_KEY) throw new CoreError(502, 'upstream', 'Billing is on but this Handroll has no Stripe key: set the secret STRIPE_KEY.');
  return new Stripe(env.STRIPE_KEY, { apiVersion: API_VERSION, httpClient: Stripe.createFetchHttpClient() });
}

/** Runs a call to Stripe; an error of Stripe's is logged and becomes a 502 with `message`, which says what to do next. */
async function atStripe<T>(message: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof CoreError) throw error;
    console.error('stripe call failed', error);
    throw new CoreError(502, 'upstream', message);
  }
}

/** Cancels a subscription at once. One that has already ended is what was wanted, whatever Stripe says to a second cancel. */
async function end(client: Stripe, id: string, message: string) {
  await atStripe(message, async () => {
    try {
      await client.subscriptions.cancel(id);
    } catch (error) {
      const now = await client.subscriptions.retrieve(id).catch(() => null);
      if (!now || !ENDED.has(now.status)) throw error;
    }
  });
}

/** Someone paid for a subscription that was cancelled at once. An `Error` in the log is what alerts the maintainer. */
const refundByHand = (why: string, subscription: string, owner: Owner) =>
  console.error(new Error(`stripe webhook ${why}: cancelled subscription ${subscription} of account ${owner}. Refund what it charged, in Stripe.`));

/** The plan a Stripe price stands for, or null for a price this Handroll never sold. */
function planOfPrice(env: Env, price: string): PaidPlan | null {
  const key = Object.entries(prices(env)).find(([, sold]) => sold.ids.includes(price))?.[0];
  const plan = key?.split(':')[0];
  return PAID_PLANS.find((p) => p === plan) ?? null;
}

/** The portal's configuration. It says which plans a person can change to, which the account's default does not. */
function portalOf(env: Env): string {
  if (env.STRIPE_PORTAL) return env.STRIPE_PORTAL;
  console.error('billing has no portal configuration: set its id in STRIPE_PORTAL');
  throw new CoreError(502, 'upstream', 'Billing is not ready here yet. Nothing was charged.');
}

const settingsUrl = (env: Env) => `${originOf(superHost(env))}/settings?billing=done`;

// `subscription` is set exactly while one exists at Stripe, whether or not it is paid and gives a plan.
type Row = { plan: PaidPlan; until: number; source: 'stripe' | 'grant'; customer: string | null; subscription: string | null; updated: number };
const rowOf = (env: Env, owner: Owner) =>
  owned(env, owner).prepare('SELECT plan, until, source, customer, subscription, updated FROM plans WHERE owner = ?').bind(owner).first<Row>();

/** Until when a subscription holds its plan, as Stripe has it now; `held` is what the owner's row already says of the same one. */
function untilOf(env: Env, sub: Stripe.Subscription, held: number | null, now: number): number {
  const grace = Number(env.BILLING_GRACE_DAYS || 0) * DAY_MS;
  if (sub.status === 'active' || sub.status === 'trialing') return Math.max(...sub.items.data.map((i) => i.current_period_end)) * 1000 + grace;
  // The unpaid invoice opened a period nobody has paid for, so the grace days run from that invoice and not from the end
  // of the period. A later unpaid invoice never adds to them.
  if (sub.status === 'past_due') return Math.min((sub.latest_invoice as Stripe.Invoice).created * 1000 + grace, held ?? Infinity);
  return Math.min(now, held ?? now); // unpaid or paused: it exists and gives nothing
}

const read = (client: Stripe, id: string) =>
  atStripe('Stripe did not answer for the subscription.', () => client.subscriptions.retrieve(id, { expand: ['latest_invoice'] }));

/**
 * Writes the owner's row from one of their subscriptions. False when the row changed since it was read, as when two
 * events arrive together: the caller tries again. The row is read before the subscription, so an answer of Stripe's
 * that is older than what another event wrote meanwhile is never written over it.
 */
async function settle(env: Env, client: Stripe, id: string, owner: Owner): Promise<boolean> {
  const db = owned(env, owner);
  const row = await rowOf(env, owner);
  const sub = await read(client, id);
  const now = Date.now();
  if (ENDED.has(sub.status)) {
    // Nothing is written over a grant or another subscription. The customer stays for a person who returns.
    await db
      .prepare('UPDATE plans SET until = MIN(until, ?3), subscription = NULL, updated = MAX(?3, updated + 1) WHERE owner = ?1 AND subscription = ?2')
      .bind(owner, sub.id, now)
      .run();
    return true;
  }
  if (sub.status === 'incomplete') return true; // the first payment is still pending
  const price = sub.items.data[0]?.price.id;
  const plan = price && planOfPrice(env, price);
  if (!plan) {
    // Someone is paying for it, so it is an error: Stripe sends the event again until the price is listed.
    console.error('stripe webhook: a price this Handroll does not know', sub.id, price);
    throw new CoreError(502, 'upstream', 'This price is not in STRIPE_PRICES. Add its id beside the plan and interval it stands for.');
  }

  const same = row?.subscription === sub.id;
  // An unpaid invoice for a change of plan is not a renewal: what the person had already paid for stays as it was until
  // that invoice is paid, and Stripe says so with another event, or gives up on it.
  if (same && sub.status === 'past_due' && (sub.latest_invoice as Stripe.Invoice).billing_reason !== 'subscription_cycle') return true;
  const until = untilOf(env, sub, same ? row.until : null, now);
  const other = same ? null : (row?.subscription ?? null);
  // An account holds one subscription, or a plan it was given. Whichever is in force stays, and the other is cancelled
  // before it charges again.
  if (row && !same && ((other && until <= now) || ((other || row.source === 'grant') && row.until > now))) {
    await end(client, sub.id, 'Stripe did not cancel a second subscription.');
    refundByHand('duplicate', sub.id, owner);
    return true;
  }
  if (other) await end(client, other, 'Stripe did not cancel the unpaid subscription this one replaces.');
  const [written] = await db.batch([
    db
      .prepare(
        `INSERT INTO plans (owner, plan, until, source, customer, subscription, updated) VALUES (?1, ?2, ?3, 'stripe', ?4, ?5, ?6)
         ON CONFLICT (owner) DO UPDATE SET plan = excluded.plan, until = excluded.until, source = 'stripe', customer = excluded.customer,
           subscription = excluded.subscription, note = '', updated = MAX(excluded.updated, plans.updated + 1)
           WHERE plans.updated = ?7 AND plans.subscription IS ?8`,
      )
      .bind(
        owner,
        plan,
        until,
        typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
        sub.id,
        now,
        row?.updated ?? null,
        row?.subscription ?? null,
      ),
    ...(until > now ? wakeAll(db, owner) : []),
  ]);
  return written!.meta.changes > 0;
}

function off(env: Env) {
  if (!billingOn(env)) throw new CoreError(404, 'not_found', 'No such page');
}

export const billing: BillingCore = {
  async checkout(env, session, input) {
    off(env);
    const plan = PAID_PLANS.find((p) => p === input.plan);
    if (!plan) throw new CoreError(400, 'bad_request', `plan is one of ${PAID_PLANS.join(', ')}`);
    const interval = BILLING_INTERVALS.find((i) => i === input.interval) as BillingInterval | undefined;
    if (!interval) throw new CoreError(400, 'bad_request', `interval is one of ${BILLING_INTERVALS.join(', ')}`);
    const row = await rowOf(env, session.owner);
    if (row?.subscription) throw new CoreError(409, 'conflict', 'You already have a subscription. Change or cancel it with Manage billing in Settings.');
    // A plan they were given would be lost to a paid one, so there is nothing to buy until it ends.
    if ((await plans.effective(env, session.owner)) !== 'free') throw new CoreError(409, 'conflict', 'You already have a plan, with nothing to pay.');
    const price = prices(env)[`${plan}:${interval}`]?.ids[0];
    if (!price) throw new CoreError(502, 'upstream', `Billing has no Stripe price for ${plan}:${interval}: set it in STRIPE_PRICES.`);
    portalOf(env); // who could not open it could not cancel, so there is nothing to buy without it
    const client = stripe(env);
    const checkout = await atStripe('Stripe did not open its checkout page. Nothing was charged. Try again in a minute.', async () => {
      // Whether tax is collected is set at Stripe, under Tax: once its settings are complete, every new checkout asks for it.
      const tax = (await client.tax.settings.retrieve()).status === 'active';
      return client.checkout.sessions.create({
        mode: 'subscription',
        line_items: [{ price, quantity: 1 }],
        // The owner goes here and nowhere else, so not in client_reference_id: the webhook reads it from the subscription.
        subscription_data: { metadata: { owner: session.owner } },
        // The name at the top of the page, which is otherwise the Stripe account's.
        branding_settings: { display_name: 'Handroll' },
        ...(row?.customer && { customer: row.customer }),
        ...(tax && { automatic_tax: { enabled: true }, ...(row?.customer && { customer_update: { address: 'auto' as const } }) }),
        // A page left open is paid late, perhaps after the account changed: an hour is enough to pay.
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        success_url: settingsUrl(env),
        cancel_url: settingsUrl(env),
      });
    });
    if (!checkout.url) throw new CoreError(502, 'upstream', 'Stripe made no checkout page. Try again.');
    return { url: checkout.url };
  },

  async portal(env, session) {
    off(env);
    const customer = (await rowOf(env, session.owner))?.customer;
    if (!customer) throw new CoreError(404, 'not_found', 'You have no billing to manage yet.');
    const configuration = portalOf(env);
    const client = stripe(env);
    const portal = await atStripe('Stripe did not open its billing page. Try again in a minute.', () =>
      client.billingPortal.sessions.create({ customer, configuration, return_url: settingsUrl(env) }),
    );
    return { url: portal.url };
  },

  async webhook(env, body, signature) {
    off(env);
    if (!env.STRIPE_WEBHOOK_SECRET) throw new CoreError(502, 'upstream', 'Billing is on but this Handroll has no STRIPE_WEBHOOK_SECRET.');
    let event: Stripe.Event;
    try {
      event = await Stripe.webhooks.constructEventAsync(body, signature, env.STRIPE_WEBHOOK_SECRET, undefined, Stripe.createSubtleCryptoProvider());
    } catch {
      throw new CoreError(400, 'bad_request', 'The Stripe-Signature does not verify.');
    }
    const id =
      event.type === 'checkout.session.completed'
        ? event.data.object.subscription
        : event.type.startsWith('customer.subscription.')
          ? (event.data.object as Stripe.Subscription).id
          : null;
    const subscriptionId = typeof id === 'string' ? id : (id?.id ?? null);
    if (!subscriptionId) return;

    const client = stripe(env);
    const sub = await read(client, subscriptionId);
    const owner = sub.metadata?.owner;
    if (!owner) return void console.warn('stripe webhook: a subscription with no owner', sub.id);
    const user = await directory(env).prepare('SELECT removed FROM users WHERE id = ?').bind(owner).first<{ removed: number | null }>();
    // An owner this Handroll never had is another's customer on the same Stripe account: nothing here to act on.
    if (!user) return void console.warn('stripe webhook: a subscription for no account here', sub.id);
    if (user.removed !== null) {
      // A checkout page stays payable for a day, and this one was paid after its account was removed.
      if (ENDED.has(sub.status)) return;
      await end(client, sub.id, 'Stripe did not cancel the subscription of a removed account.');
      return void refundByHand('removed account', sub.id, owner);
    }
    for (let tries = 0; tries < 5; tries++) if (await settle(env, client, sub.id, owner)) return;
    throw new CoreError(409, 'conflict', "The account's plan kept changing while this event was handled. Send it again.");
  },

  async cancel(env, owner) {
    const subscription = (await rowOf(env, owner))?.subscription;
    if (!subscription) return null;
    await end(stripe(env), subscription, 'Stripe did not cancel your subscription, so nothing was removed. Try again in a minute.');
    return subscription;
  },
};
