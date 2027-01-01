import Stripe from 'stripe';
import { BILLING_INTERVALS, CoreError, PAID_PLANS, type BillingCore, type BillingInterval, type Owner, type PaidPlan } from '../contract';
import { originOf } from './auth';
import { crossing, directory, owned } from './db';
import { wakeAll } from './idle';
import { newcomers } from './newcomers';
import { billingOn } from './plan-sql';
import { ending, paidAhead, plans, prices } from './plans';
import { countBilling } from './ratelimit';
import { superHost } from '../host';

// Paying for a plan, through Stripe's hosted Checkout and billing portal: Handroll draws no payment screen, keeps no
// card and no email address, only Stripe's ids for the customer and the subscription.
//
// The webhook writes paid plans, and it never trusts an event's body for state: it takes the subscription's id from the
// event, reads the subscription and its paid invoices from Stripe, and writes the owner's `plans` row from those. So events
// delivered out of order, or twice, end the same, with no log of events and no ordering to keep. A person who comes back
// from paying before the event has arrived has their new plan written the same way, and the tick looks again at what may
// have changed with no event.

/** The Stripe API version this code is written against. Pinned, so a change at Stripe's end changes nothing here. */
const API_VERSION = '2026-11-18.endive';

/** The statuses no subscription comes back from. In every other one it exists at Stripe and may still charge, paid or not. */
const ENDED = new Set(['canceled', 'incomplete_expired']);

const DAY_MS = 86_400_000;
/** How long a subscription in which something waits is left before the tick looks again. */
const SOON_MS = 15 * 60_000;
/** Subscriptions and checkouts the tick looks at each time. */
const CHECKS = 50;
/** How long a tick goes on asking Stripe: a slow one must not hold the tick. */
const CHECK_MS = 60_000;

function stripe(env: Env) {
  if (!env.STRIPE_KEY) throw new CoreError(502, 'upstream', 'Billing is on but this Handroll has no Stripe key: set the secret STRIPE_KEY.');
  // Ten seconds for each call, which is tried twice at most.
  return new Stripe(env.STRIPE_KEY, { apiVersion: API_VERSION, httpClient: Stripe.createFetchHttpClient(), timeout: 10_000, maxNetworkRetries: 1 });
}

/** Runs a call to Stripe; an error of Stripe's is logged and becomes a 502 with `message`, which says what to do next. */
async function atStripe<T>(message: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof CoreError) throw error;
    console.error('stripe call failed', error);
    throw Object.assign(new CoreError(502, 'upstream', message), { cause: error });
  }
}

/** Whether Stripe refused because it is asked too much, or did not answer in time: the next call would fare the same. */
const swamped = ({ cause }: { cause?: unknown }) => cause instanceof Stripe.errors.StripeRateLimitError || cause instanceof Stripe.errors.StripeConnectionError;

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
    // Settings speaks of a payment made, so only of one that went through. One still on its way is the maintainer's to look at.
    if (status === 'paid') await owned(env, owner).prepare('UPDATE plans SET refund = ?2 WHERE owner = ?1').bind(owner, Date.now()).run();
    console.error(new Error(`stripe ${why}: subscription ${sub.id} of account ${owner} was not needed and is cancelled. Refund what it charged, in Stripe.`));
    await atStripe('Stripe did not mark a subscription to refund.', () => client.subscriptions.update(sub.id, { metadata: { refund: 'owed' } }));
  }
  await end(client, sub.id, 'Stripe did not cancel a subscription that was not needed.');
}

/**
 * Whether Stripe has nothing to charge a renewal to: no way to pay on the subscription, nor on the customer, which is where
 * it looks next. So it is when a code for the whole price ends and no card was ever asked for.
 */
async function nothingToCharge(client: Stripe, sub: Stripe.Subscription): Promise<boolean> {
  if (sub.default_payment_method || sub.default_source) return false;
  const customer = await atStripe(NO_ANSWER, () => client.customers.retrieve(idOf(sub.customer)!));
  return customer.deleted === true || !(customer.invoice_settings.default_payment_method || customer.default_source);
}

/**
 * Whether a subscription was bought with a code that is not Handroll's. The Stripe account is shared, and Checkout takes any
 * code of its. A coupon that names products takes nothing off others, so one that names some and came through is for ours, and
 * one that names none is not. A discount with no code was put there by hand, at Stripe.
 */
async function foreignCode(client: Stripe, checkout: string, sub: Stripe.Subscription): Promise<boolean> {
  const session = await sessionOf(client, checkout);
  if (idOf(session?.subscription ?? null) !== sub.id) return false;
  for (const { promotion_code } of session?.discounts ?? []) {
    if (!promotion_code) continue;
    // From the code itself: beside a code, the session's own `coupon` is null. Stripe leaves the products out unless asked.
    const { promotion } = await atStripe(NO_ANSWER, () => client.promotionCodes.retrieve(idOf(promotion_code)!, { expand: ['promotion.coupon.applies_to'] }));
    if (!(promotion.coupon as Stripe.Coupon | null)?.applies_to?.products.length) return true;
  }
  return false;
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
  plan: string;
  until: number;
  source: 'stripe' | 'grant';
  customer: string | null;
  subscription: string | null;
  checkout: string | null;
  paid_until: number | null;
  updated: number;
};
const rowOf = (env: Env, owner: Owner) =>
  owned(env, owner)
    .prepare('SELECT plan, until, source, customer, subscription, checkout, paid_until, updated FROM plans WHERE owner = ?')
    .bind(owner)
    .first<Row>();

/** Whether a payment for it failed: Stripe tries again while it is `past_due`, and has given up when it is `unpaid`. */
const unpaid = (sub: Stripe.Subscription) => sub.status === 'past_due' || sub.status === 'unpaid';
/** Whether its last invoice is a renewal that nobody has paid. */
const unpaidRenewal = (sub: Stripe.Subscription) => {
  const last = sub.latest_invoice as Stripe.Invoice | null;
  return last?.billing_reason === 'subscription_cycle' && last.status !== 'paid';
};
/** The end of the period a subscription is in, in unix ms. */
const periodEnd = (sub: Stripe.Subscription) => Math.max(...sub.items.data.map((i) => i.current_period_end)) * 1000;
const graceMs = (env: Env) => Number(env.BILLING_GRACE_DAYS || 0) * DAY_MS;

const NO_ANSWER = 'Stripe did not answer. Try again in a minute.';

const read = (client: Stripe, id: string) => atStripe(NO_ANSWER, () => client.subscriptions.retrieve(id, { expand: ['latest_invoice'] }));

/** What was paid for: a plan, until when, in unix ms, and whether any of its invoices cost something, which a trial or a code for the whole price does not. */
type Paid = { plan: PaidPlan; until: number; charged: boolean };

/**
 * What a subscription was last paid for, from its paid invoices and nothing else, or null when nobody has paid yet. The
 * subscription itself says what it was changed to, paid or not, and an event only that something changed. So whichever
 * events come late, twice or never, the next look finds the same.
 */
async function paidFor(env: Env, client: Stripe, id: string): Promise<Paid | null> {
  // Newest first. A change of plan is an invoice too: what is left of the old plan given back, and the new one charged. The
  // longest charge is the plan it is on; an older one is of a period that is over.
  const { data } = await atStripe(NO_ANSWER, () => client.invoices.list({ subscription: id, status: 'paid', limit: 20 }));
  for (const invoice of data) {
    const charges = invoice.lines.data.filter((l) => l.pricing?.price_details && !credit(l));
    if (!charges.length) continue;
    const end = Math.max(...charges.map((l) => l.period.end));
    const [plan, another] = new Set(charges.filter((l) => l.period.end === end).map((l) => knownPlan(env, id, idOf(l.pricing!.price_details!.price)!)));
    // Stripe marks the credit of every change it can trace. Should it not have, neither plan is guessed.
    if (another) {
      console.error(
        new Error(
          `stripe invoice: ${invoice.id} of subscription ${id} charges for two plans until the same day, so the plan of its owner stays as it was. Look at it in Stripe.`,
        ),
      );
      throw new CoreError(502, 'upstream', 'This invoice charges for two plans at once.');
    }
    return { plan: plan!, until: end * 1000, charged: data.some((i) => i.total > 0) };
  }
  return null;
}

/**
 * Whether a line gives back what is left of a plan. Stripe says so by naming what it was charged on. The amount alone does
 * not tell: after a code for the whole price nothing is given back, and nothing may be charged either.
 */
function credit({ amount, parent }: Stripe.InvoiceLineItem): boolean {
  const from = parent?.subscription_item_details ?? parent?.invoice_item_details;
  return amount < 0 || !!from?.proration_details?.credited_items;
}

/** The plan of a price, which has to be a known one: someone is paying for it, so Stripe sends the event again until it is listed. */
function knownPlan(env: Env, id: string, price: string): PaidPlan {
  const plan = planOfPrice(env, price);
  if (plan) return plan;
  console.error('stripe webhook: a price this Handroll does not know', id, price);
  throw new CoreError(502, 'upstream', 'This price is not in STRIPE_PRICES. Add its id beside the plan and interval it stands for.');
}

/**
 * Writes the owner's row from one of their subscriptions. False when the row changed since it was read, as when two
 * events arrive together, or when the subscription ended meanwhile: the caller tries again. The row is read before the
 * subscription, so an answer of Stripe's that is older than what another event wrote meanwhile is never written over it.
 */
async function settle(env: Env, client: Stripe, id: string, owner: Owner): Promise<boolean> {
  const db = owned(env, owner);
  const row = await rowOf(env, owner);
  const sub = await read(client, id);
  const now = Date.now();
  if (sub.status === 'incomplete') return true; // the first payment is still pending
  const same = row?.subscription === sub.id;
  const ended = ENDED.has(sub.status);
  // Nothing is written over a grant or another subscription. The customer stays for a person who returns.
  if (ended && !same) return true;
  const paid = await paidFor(env, client, sub.id);
  // Whether the money went back, which `refund` in its metadata or a dispute says.
  const back = !!sub.metadata.refund || sub.cancellation_details?.reason === 'payment_disputed';
  // Goes right after the statement that writes the plan, and does nothing when that one did not.
  const noLongerNew = paid?.charged && !back ? [newcomers.end(db, owner)] : [];

  // A renewal that nothing can pay. Whether Stripe ever ends such a subscription is a setting there, and while it exists
  // nothing else can be bought or given, so it is ended here. The row is written first: the event of the cancel then finds
  // no subscription to end, and a cancel that fails is tried again with this event.
  const stuck = !ended && unpaid(sub) && unpaidRenewal(sub) && (await nothingToCharge(client, sub));
  if (stuck && !same) {
    await end(client, sub.id, 'Stripe did not cancel a subscription that nothing can pay for.');
    return true;
  }
  if (ended || stuck) {
    // However it ended, what was paid for stays until its end, on the plan it was paid for, and a renewal that failed adds
    // the grace days. Not when that money went back.
    const kept = back ? null : paid;
    const until = kept ? kept.until + (unpaidRenewal(sub) ? graceMs(env) : 0) : Math.min(row!.until, now);
    const [written] = await db.batch([
      db
        .prepare(
          `UPDATE plans SET plan = ?3, until = ?4, subscription = NULL, paid_until = ?5, cancel_at = NULL, renews = NULL, updated = MAX(?6, updated + 1)
             WHERE owner = ?1 AND subscription = ?2 AND updated = ?7`,
        )
        .bind(owner, sub.id, kept?.plan ?? row!.plan, until, kept?.until ?? null, now, row!.updated),
      ...noLongerNew,
      ...(until > now ? wakeAll(db, owner) : []),
    ]);
    if (!written!.meta.changes) return false;
    if (stuck) await end(client, sub.id, 'Stripe did not cancel a subscription that nothing can pay for.');
    return true;
  }

  // The plan it is on at Stripe, which a change nobody has paid for has already changed.
  const plan = knownPlan(env, sub.id, sub.items.data[0]?.price.id ?? '');
  // The grace days follow what was paid for. Before the first payment is through, as from a bank, they follow its invoice.
  const last = sub.latest_invoice as Stripe.Invoice | null;
  const until = (paid?.until ?? (last?.created ?? sub.created) * 1000) + graceMs(env);
  // Whether this very plan and period are paid for. Not when a renewal or a change of plan waits for its payment.
  const current = !!paid && paid.plan === plan && paid.until > periodEnd(sub) - DAY_MS;
  const other = same ? null : (row?.subscription ?? null);
  // An account holds one subscription, a plan it was given, or days it paid for of one that is over. Whichever is in
  // force stays, and the other is cancelled before it charges again.
  if (row && !same && ((other && until <= now) || ((other || row.source === 'grant' || paidAhead(row)) && row.until > now))) {
    await endPaid(env, client, sub, owner, 'duplicate');
    return true;
  }
  if (row?.checkout && !same && (await foreignCode(client, row.checkout, sub))) {
    // An `Error`, since a code of ours that lacks its products ends here too.
    console.error(new Error(`stripe code: subscription ${sub.id} of account ${owner} used a code whose coupon names no product, and is cancelled.`));
    await endPaid(env, client, sub, owner, 'code');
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
        paid?.plan ?? plan,
        until,
        idOf(sub.customer),
        sub.id,
        now,
        row?.updated ?? null,
        row?.subscription ?? null,
        paid?.until ?? null,
        // When it was cancelled for. With a payment due Stripe counts from a period nobody has paid for, and the plan stops
        // at `until` if that is sooner.
        sub.cancel_at && Math.min(sub.cancel_at * 1000, current ? Infinity : until),
        // Whether this plan goes on when its period ends. A schedule is a smaller or shorter plan that starts then.
        current && sub.status === 'active' && !sub.cancel_at && !sub.schedule ? 1 : null,
      ),
    ...noLongerNew,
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

const subscribed = () => new CoreError(409, 'conflict', 'You already have a subscription. See Manage billing in Settings.');

/**
 * Writes the plan of a subscription that was just paid for, when the webhook has not yet. From then on, what happens to it
 * is the webhook's. When the plan is still not there it alerts the maintainer and is refused, naming the `checkout` it was
 * paid at, so Settings can ask for it again. False when the subscription was not taken and is over, so there is none to wait for.
 */
async function arrive(env: Env, client: Stripe, sub: Stripe.Subscription, owner: Owner, checkout: string): Promise<boolean> {
  if ((await rowOf(env, owner))?.subscription === sub.id) return true;
  const failed = await record(env, client, sub.id, owner).catch((error: unknown) => error);
  if ((await plans.effective(env, owner)) !== 'free' && !ending(await rowOf(env, owner))) return true;
  if (!failed && ENDED.has((await read(client, sub.id)).status)) return false;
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

/**
 * The last checkout of an owner with no subscription: when it was paid and nothing said so, its plan is written now. One that
 * is over is forgotten, so it is looked at once.
 */
async function found(env: Env, client: Stripe, checkout: string, owner: Owner) {
  const session = await sessionOf(client, checkout);
  if (session?.status === 'open') return;
  const id = idOf(session?.subscription ?? null);
  if (id) {
    if ((await read(client, id)).status === 'incomplete') return;
    await record(env, client, id, owner);
  }
  await owned(env, owner).prepare('UPDATE plans SET checkout = NULL WHERE owner = ?1 AND checkout = ?2').bind(owner, checkout).run();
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
      if (!ending(row) && (await plans.effective(env, owner)) !== 'free') throw new CoreError(409, 'conflict', 'You already have a plan, with nothing to pay.');
      const before = row?.checkout ?? null;
      const paid = before && (await shut(client, before));
      if (paid) {
        if (await arrive(env, client, paid, owner, before)) throw subscribed();
        continue;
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
          // The law wants how to cancel said before a card is given, and this is where it is. Stripe says beside it that it renews.
          custom_text: {
            submit: { message: `Renews until you cancel: Handroll, Settings, Manage billing. No refund for part of a period. Terms: ${superHost(env)}/terms` },
          },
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

  async check(env, now) {
    if (!billingOn(env) || !env.STRIPE_KEY) return 0;
    const client = stripe(env);
    // Every owner's rows at once: the tick knows no owner. A subscription is looked at daily, and soon again while
    // something in it waits: its period is over, or it is not said to go on and nobody cancelled it. In any order, so that
    // those which fail or change nothing never keep the others waiting.
    const { results } = await crossing(env, 'billing.check')
      .prepare(
        `SELECT owner, subscription, checkout FROM plans
          WHERE CASE WHEN subscription IS NULL THEN checkout IS NOT NULL
            ELSE updated < ?1 - ${DAY_MS} OR (updated < ?1 - ${SOON_MS} AND (paid_until IS NULL OR paid_until <= ?1 OR (renews IS NULL AND cancel_at IS NULL))) END
          ORDER BY RANDOM() LIMIT ${CHECKS}`,
      )
      .bind(now)
      .all<{ owner: Owner; subscription: string | null; checkout: string | null }>();
    const errors: unknown[] = [];
    const began = Date.now();
    let looked = 0;
    // One at a time: a few at most are due, and Stripe counts how fast it is asked. Those not reached wait for the next tick.
    for (const { owner, subscription, checkout } of results) {
      if (Date.now() - began > CHECK_MS) break;
      looked++;
      try {
        await (subscription ? record(env, client, subscription, owner) : found(env, client, checkout!, owner));
      } catch (error) {
        errors.push(error);
        if (swamped(error as Error)) break;
      }
    }
    if (errors.length) throw new AggregateError(errors, `billing.check: ${errors.length} of ${looked} failed`);
    return looked;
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
