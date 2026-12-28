import Stripe from 'stripe';
import { BILLING_INTERVALS, CoreError, PAID_PLANS, type BillingCore, type BillingInterval, type Owner, type PaidPlan } from '../contract';
import { originOf } from './auth';
import { directory, owned } from './db';
import { wakeAll } from './idle';
import { billingOn } from './plan-sql';
import { plans, prices } from './plans';
import { countBilling } from './ratelimit';
import { superHost } from '../host';

// Paying for a plan, through Stripe's hosted Checkout and billing portal: Handroll draws no payment screen, keeps no
// card and no email address, only Stripe's ids for the customer and the subscription.
//
// The webhook writes paid plans, and it never trusts an event's body for state: it takes the subscription's id from the
// event, reads the subscription from Stripe, and writes the owner's `plans` row from that. So events delivered out of
// order, or twice, end the same, with no log of events and no ordering to keep. A person who comes back from paying
// before the event has arrived has their new plan written the same way; renewals and cancellations are the webhook's.

/** The Stripe API version this code is written against. Pinned, so a change at Stripe's end changes nothing here. */
const API_VERSION = '2026-11-18.endive';

/** The statuses no subscription comes back from. In every other one it exists at Stripe and may still charge, paid or not. */
const ENDED = new Set(['canceled', 'incomplete_expired']);

const DAY_MS = 86_400_000;

function stripe(env: Env) {
  if (!env.STRIPE_KEY) throw new CoreError(502, 'upstream', 'Billing is on but this Handroll has no Stripe key: set the secret STRIPE_KEY.');
  return new Stripe(env.STRIPE_KEY, { apiVersion: API_VERSION, httpClient: Stripe.createFetchHttpClient(), timeout: 10_000, maxNetworkRetries: 1 });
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

/**
 * Cancels a subscription that was not needed. What it charged is refunded by hand: an `Error` in the log alerts the
 * maintainer, a search for `metadata:refund=owed` in Stripe's dashboard lists every one still owed, and Settings tells its
 * owner. The mark comes after both and before the cancel, so a run cut short is taken up by the next one: without the mark
 * it may tell twice, and with it only the cancel is left. One that charged nothing, as with a code for the whole price, is
 * only cancelled.
 */
async function endPaid(env: Env, client: Stripe, sub: Stripe.Subscription, owner: Owner, why: string) {
  // By its total: one paid from the customer's credit has an `amount_paid` of 0 too, and it cost them that credit.
  const { status, total } = sub.latest_invoice as Stripe.Invoice;
  const free = status === 'paid' && total === 0;
  if (!free && !sub.metadata.refund) {
    await owned(env, owner).prepare('UPDATE plans SET refund = ?2 WHERE owner = ?1').bind(owner, Date.now()).run();
    console.error(new Error(`stripe ${why}: subscription ${sub.id} of account ${owner} was not needed and is cancelled. Refund what it charged, in Stripe.`));
    await atStripe('Stripe did not mark a subscription to refund.', () => client.subscriptions.update(sub.id, { metadata: { refund: 'owed' } }));
  }
  await end(client, sub.id, 'Stripe did not cancel a subscription that was not needed.');
}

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
type Row = {
  until: number;
  source: 'stripe' | 'grant';
  customer: string | null;
  subscription: string | null;
  checkout: string | null;
  updated: number;
};
const rowOf = (env: Env, owner: Owner) =>
  owned(env, owner).prepare('SELECT until, source, customer, subscription, checkout, updated FROM plans WHERE owner = ?').bind(owner).first<Row>();

const live = (sub: Stripe.Subscription) => sub.status === 'active' || sub.status === 'trialing';
/** The end of the period a subscription is in, in unix ms. */
const periodEnd = (sub: Stripe.Subscription) => Math.max(...sub.items.data.map((i) => i.current_period_end)) * 1000;
/**
 * When a subscription that was cancelled ends, in unix ms; null for one that renews. With a payment due, Stripe counts from
 * a period nobody has paid for, and the plan stops at `until` if that is sooner.
 */
const cancelAt = (sub: Stripe.Subscription, until: number) => sub.cancel_at && Math.min(sub.cancel_at * 1000, sub.status === 'past_due' ? until : Infinity);
/** Whether the same plan goes on when its period ends. A schedule is a smaller or shorter plan that starts then. */
const renews = (sub: Stripe.Subscription) => (sub.status === 'active' && !sub.cancel_at && !sub.schedule ? 1 : null);

/** Until when a subscription holds its plan, as Stripe has it now; `held` is what the owner's row already says of the same one. */
function untilOf(env: Env, sub: Stripe.Subscription, held: number | null, now: number): number {
  const grace = Number(env.BILLING_GRACE_DAYS || 0) * DAY_MS;
  if (live(sub)) return periodEnd(sub) + grace;
  // The unpaid invoice opened a period nobody has paid for, so the grace days run from that invoice and not from the end
  // of the period. A later unpaid invoice never adds to them.
  if (sub.status === 'past_due') return Math.min((sub.latest_invoice as Stripe.Invoice).created * 1000 + grace, held ?? Infinity);
  return Math.min(now, held ?? now); // unpaid or paused: it exists and gives nothing
}

const NO_ANSWER = 'Stripe did not answer. Try again in a minute.';

const read = (client: Stripe, id: string) => atStripe(NO_ANSWER, () => client.subscriptions.retrieve(id, { expand: ['latest_invoice'] }));

/**
 * Writes the owner's row from one of their subscriptions. False when the row changed since it was read, as when two
 * events arrive together, or when the subscription ended meanwhile: the caller tries again. The row is read before the subscription, so an answer of Stripe's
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
      .prepare(
        'UPDATE plans SET until = MIN(until, ?3), subscription = NULL, paid_until = NULL, cancel_at = NULL, renews = NULL, updated = MAX(?3, updated + 1) WHERE owner = ?1 AND subscription = ?2',
      )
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
  // that invoice is paid, and Stripe says so with another event, or gives up on it. They may cancel it meanwhile.
  if (same && sub.status === 'past_due' && (sub.latest_invoice as Stripe.Invoice).billing_reason !== 'subscription_cycle') {
    const { meta } = await db
      .prepare('UPDATE plans SET cancel_at = ?3, renews = NULL, updated = MAX(?4, updated + 1) WHERE owner = ?1 AND subscription = ?2 AND updated = ?5')
      .bind(owner, sub.id, cancelAt(sub, row.until), now, row.updated)
      .run();
    return meta.changes > 0;
  }
  const until = untilOf(env, sub, same ? row.until : null, now);
  const other = same ? null : (row?.subscription ?? null);
  // An account holds one subscription, or a plan it was given. Whichever is in force stays, and the other is cancelled
  // before it charges again.
  if (row && !same && ((other && until <= now) || ((other || row.source === 'grant') && row.until > now))) {
    await endPaid(env, client, sub, owner, 'duplicate');
    return true;
  }
  if (other) await end(client, other, 'Stripe did not cancel the unpaid subscription this one replaces.');
  const [written] = await db.batch([
    db
      .prepare(
        `INSERT INTO plans (owner, plan, until, source, customer, subscription, updated, paid_until, cancel_at, renews)
           VALUES (?1, ?2, ?3, 'stripe', ?4, ?5, ?6, ?9, ?10, ?11)
         ON CONFLICT (owner) DO UPDATE SET plan = excluded.plan, until = excluded.until, source = 'stripe', customer = excluded.customer,
           subscription = excluded.subscription, paid_until = excluded.paid_until, cancel_at = excluded.cancel_at, renews = excluded.renews, note = '', updated = MAX(excluded.updated, plans.updated + 1)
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
        live(sub) ? periodEnd(sub) : null,
        cancelAt(sub, until),
        renews(sub),
      ),
    ...(until > now ? wakeAll(db, owner) : []),
  ]);
  // The event that says a new subscription is over finds no row to end until this one is written, so it is read once more.
  return written!.meta.changes > 0 && (same || !ENDED.has((await read(client, sub.id)).status));
}

/** Writes the owner's row from one of their subscriptions, however often it changes meanwhile. */
async function record(env: Env, client: Stripe, id: string, owner: Owner) {
  for (let tries = 0; tries < 5; tries++) if (await settle(env, client, id, owner)) return;
  throw new CoreError(409, 'conflict', "The account's plan kept changing while this was recorded. Send it again.");
}

/** The id in a field of Stripe's that holds an object or only its id. */
const idOf = (thing: string | { id: string } | null) => (typeof thing === 'string' ? thing : (thing?.id ?? null));

/** A checkout session as Stripe has it now, or null when Stripe knows none by that id. */
const sessionOf = (client: Stripe, id: string) =>
  atStripe(NO_ANSWER, () =>
    client.checkout.sessions.retrieve(id).catch((error: unknown) => {
      if (error instanceof Stripe.errors.StripeError && error.statusCode === 404) return null;
      throw error;
    }),
  );

const subscribed = () => new CoreError(409, 'conflict', 'You already have a subscription. Change or cancel it with Manage billing in Settings.');

/**
 * Writes the plan of a subscription that was just paid for, when the webhook has not yet. From then on, what happens to it
 * is the webhook's. When the plan is still not there it alerts the maintainer and is refused, naming the `checkout` it was
 * paid at, so Settings can ask for it again.
 */
async function arrive(env: Env, client: Stripe, sub: Stripe.Subscription, owner: Owner, checkout: string) {
  if ((await rowOf(env, owner))?.subscription === sub.id) return;
  const failed = await record(env, client, sub.id, owner).catch((error: unknown) => error);
  if ((await plans.effective(env, owner)) !== 'free') return;
  console.error(new Error(`stripe checkout: account ${owner} paid and has no plan. Subscription ${sub.id} is ${sub.status}.`, { cause: failed }));
  throw new CoreError(502, 'upstream', 'You paid, and your plan is not here yet. Do not pay again. Try again in a minute.', { checkout });
}

/** Makes sure nobody can still pay at a checkout page. Answers the subscription it was paid for, when that is not over. */
async function shut(client: Stripe, id: string): Promise<Stripe.Subscription | null> {
  let last = await sessionOf(client, id);
  if (last?.status === 'open') {
    // Refused when it was paid, or ran out, since it was read.
    await client.checkout.sessions.expire(id).catch(() => {});
    last = await sessionOf(client, id);
    if (last?.status === 'open') throw new CoreError(502, 'upstream', NO_ANSWER);
  }
  const paid = last && idOf(last.subscription);
  const sub = paid && (await read(client, paid));
  return sub && !ENDED.has(sub.status) ? sub : null;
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
    const { owner } = session;
    await countBilling(env, owner);
    const price = prices(env)[`${plan}:${interval}`]?.ids[0];
    if (!price) throw new CoreError(502, 'upstream', `Billing has no Stripe price for ${plan}:${interval}: set it in STRIPE_PRICES.`);
    portalOf(env); // who could not open it could not cancel, so there is nothing to buy without it
    const client = stripe(env);
    for (let tries = 0; tries < 3; tries++) {
      const row = await rowOf(env, owner);
      if (row?.subscription) throw subscribed();
      // A plan they were given would be lost to a paid one, so there is nothing to buy until it ends.
      if ((await plans.effective(env, owner)) !== 'free') throw new CoreError(409, 'conflict', 'You already have a plan, with nothing to pay.');
      const before = row?.checkout ?? null;
      const paid = before && (await shut(client, before));
      if (paid) {
        await arrive(env, client, paid, owner, before);
        throw subscribed();
      }
      const checkout = await atStripe('Stripe did not open its checkout page. Nothing was charged. Try again in a minute.', async () => {
        // Whether tax is collected is set at Stripe, under Tax: once its settings are complete, every new checkout asks for it.
        const tax = (await client.tax.settings.retrieve()).status === 'active';
        return client.checkout.sessions.create({
          mode: 'subscription',
          line_items: [{ price, quantity: 1 }],
          // Of what the Stripe account takes, only these. Apple Pay and Google Pay come with cards. The portal's
          // configuration names the same.
          allowed_payment_method_types: ['card', 'link'],
          // A field for a code made at Stripe. A code that takes off the whole price asks for no card: when it ends, the
          // renewal has nothing to charge, and the plan lapses as one whose payment failed.
          allow_promotion_codes: true,
          payment_method_collection: 'if_required',
          // The owner goes here and nowhere else, so not in client_reference_id: the webhook reads it from the subscription.
          subscription_data: { metadata: { owner } },
          // The name at the top of the page, which is otherwise the Stripe account's.
          branding_settings: { display_name: 'Handroll' },
          ...(row?.customer && { customer: row.customer }),
          ...(tax && { automatic_tax: { enabled: true }, ...(row?.customer && { customer_update: { address: 'auto' as const } }) }),
          // A page left open is paid late, perhaps after the account changed: an hour is enough to pay.
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          // Stripe writes the session's id there, and Settings sends it to `returned`.
          success_url: `${settingsUrl(env)}&checkout={CHECKOUT_SESSION_ID}`,
          cancel_url: settingsUrl(env),
        });
      });
      if (!checkout.url) break;
      // Its address is given out only once its id is kept. When another tab or device was first, or a plan arrived, nobody
      // ever sees this page, and all of it is looked at again.
      const kept = await owned(env, owner)
        .prepare(
          `INSERT INTO plans (owner, plan, until, source, checkout, updated) VALUES (?1, ?2, 0, 'stripe', ?3, 0)
           ON CONFLICT (owner) DO UPDATE SET checkout = excluded.checkout WHERE plans.checkout IS ?4 AND plans.subscription IS NULL`,
        )
        .bind(owner, plan, checkout.id, before)
        .run();
      if (kept.meta.changes) return { url: checkout.url };
    }
    throw new CoreError(502, 'upstream', 'Stripe made no checkout page. Try again.');
  },

  async returned(env, session, input) {
    off(env);
    const { owner } = session;
    const { checkout } = input;
    if (typeof checkout !== 'string' || !/^cs_\w+$/.test(checkout)) throw new CoreError(400, 'bad_request', 'checkout is the id of a Stripe Checkout session');
    await countBilling(env, owner);
    const client = stripe(env);
    const paid = await sessionOf(client, checkout);
    const id = paid && idOf(paid.subscription);
    const sub = id && (await read(client, id));
    if (!sub || sub.metadata?.owner !== owner) throw new CoreError(404, 'not_found', 'You have no such checkout.');
    if (!ENDED.has(sub.status)) await arrive(env, client, sub, owner, checkout);
  },

  async portal(env, session) {
    off(env);
    await countBilling(env, session.owner);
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
    const subscriptionId = idOf(id);
    if (!subscriptionId) return;

    const client = stripe(env);
    const sub = await read(client, subscriptionId);
    const owner = sub.metadata?.owner;
    if (!owner) return void console.warn('stripe webhook: a subscription with no owner', sub.id);
    const user = await directory(env).prepare('SELECT removed FROM users WHERE id = ?').bind(owner).first<{ removed: number | null }>();
    // An owner this Handroll never had is another's customer on the same Stripe account: nothing here to act on.
    if (!user) return void console.warn('stripe webhook: a subscription for no account here', sub.id);
    if (user.removed !== null) {
      // A checkout page stays payable for an hour, and this one was paid after its account was removed.
      if (ENDED.has(sub.status)) return;
      return endPaid(env, client, sub, owner, 'removed account');
    }
    await record(env, client, sub.id, owner);
  },

  async cancel(env, owner) {
    const row = await rowOf(env, owner);
    if (!row?.subscription && !row?.checkout) return null;
    const client = stripe(env);
    const refused = 'Stripe did not cancel your subscription, so nothing was removed. Try again in a minute.';
    try {
      const paid = row.checkout && (await shut(client, row.checkout));
      // Its event has not come, so it was paid and gave no plan. A first payment still pending may yet go through, so it
      // is marked to be looked at too.
      if (paid && paid.id !== row.subscription) await endPaid(env, client, paid, owner, 'removed account');
      if (row.subscription) await end(client, row.subscription, refused);
    } catch (error) {
      if (error instanceof CoreError && error.code === 'upstream') throw new CoreError(502, 'upstream', refused);
      throw error;
    }
    return row.subscription;
  },
};
