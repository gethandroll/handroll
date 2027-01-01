import { PAID_PLANS, PLANS } from '../contract';

// Whether billing is on, and the SQL that says which plan holds and which apps it locks. Apart from src/core/plans.ts
// because the readers of an app (attention, access, idle) build it into statements of their own, and plans.ts, which
// writes, stands on them.

export const billingOn = (env: Env) => env.BILLING === 'on';

/**
 * SQL for the plan in force for the owner named by `owner` (SQL) at `now` (SQL): a key of PLANS. Between billing being
 * turned on and the tick that writes the first grants (`plans.start`) an account with no row has the larger plan.
 */
export const planSql = (owner: string, now: string) =>
  `COALESCE((SELECT plan FROM plans WHERE owner = ${owner} AND until > ${now}), CASE WHEN EXISTS (SELECT 1 FROM billing_start) THEN 'free' ELSE 'pro' END)`;

/** SQL for how many apps the owner named by `owner` may have at `now`. */
export const appsAllowedSql = (owner: string, now: string) =>
  `CASE ${planSql(owner, now)} ${PAID_PLANS.map((k) => `WHEN '${k}' THEN ${PLANS[k].apps}`).join(' ')} ELSE ${PLANS.free.apps} END`;

/**
 * SQL that is true when the app `a` (an alias of `apps`) is locked at `now`: its owner has more apps than the plan
 * allows, and at least that many of their other apps were opened more recently (ties go to the newer app; an app is
 * opened when it is made). An admin's apps are never locked, as they may have any number. Nothing is
 * deleted: upgrading, or removing apps until the count fits, unlocks it at once, since this is read each time.
 */
export const lockedSql = (a: string, now: string) =>
  `(NOT EXISTS (SELECT 1 FROM users WHERE id = ${a}.owner AND admin = 1) AND (SELECT COUNT(*) FROM apps o WHERE o.owner = ${a}.owner AND o.deleted IS NULL AND o.id != ${a}.id
      AND (COALESCE(o.active, o.created) > COALESCE(${a}.active, ${a}.created)
        OR (COALESCE(o.active, o.created) = COALESCE(${a}.active, ${a}.created) AND (o.created > ${a}.created OR (o.created = ${a}.created AND o.id > ${a}.id)))))
    >= ${appsAllowedSql(`${a}.owner`, now)})`;

/**
 * What a locked app says, on its own host and to an agent that runs its script. `member` is set for someone the owner
 * let in: the lock is the owner's plan, and nothing on the member's own plan changes it, so they are told no more.
 */
export const lockedWords = (name: string, member = false) =>
  member
    ? `${name} is locked: its owner's plan has no room for it now. Nothing in it is deleted, and it opens again once they make room.`
    : `${name} is locked: your plan holds fewer apps than you have, and this is not one you opened most recently. Nothing in it is deleted. Remove apps until the rest fit your plan, and it opens again.`;
