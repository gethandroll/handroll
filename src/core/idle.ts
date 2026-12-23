import { LIMITS, type IdleCore, type Owner } from '../contract';
import { crossing, owned, type Handle, type Statement } from './db';
import { billingOn, planSql } from './plan-sql';

// An app of a free account that nobody opens falls asleep: its script's schedule and record triggers stop
// (src/core/attention.ts holds them while `apps.idle` is set), and the app list says so. The app itself still opens,
// and opening it is what wakes it, with no extra screen. An app with no script has nothing to stop, so it never sleeps; nor do paid accounts' apps, or any with billing off:
// a plan that starts wakes the owner's apps in the batch that writes it (`wakeAll`).
// `apps.active` is written at most once a day, so an app opened all day costs one write. It is written with billing off
// too, so that when billing is turned on, which apps were opened lately is already known.

const DAY_MS = 86_400_000;
/** The cron runs every five minutes on the clock (wrangler.jsonc), so one tick a day is inside the day's first five. */
const TICK_MS = 300_000;

/** Skips the record changes a sleeping app was never given: they do not run on waking. */
const SKIP = 'UPDATE scripts SET cursor = (SELECT COALESCE(MAX(id), 0) FROM events WHERE app_id = scripts.app_id)';

/** Wakes every app of an owner, for the batch that puts them on a paid plan. When each was last opened does not change. */
export const wakeAll = (db: Handle<'owned'>, owner: Owner): Statement<'owned'>[] => [
  db.prepare(`${SKIP} WHERE owner = ?1 AND app_id IN (SELECT id FROM apps WHERE owner = ?1 AND idle IS NOT NULL)`).bind(owner),
  db.prepare('UPDATE apps SET idle = NULL WHERE owner = ?1 AND idle IS NOT NULL').bind(owner),
];

/** Whether opening an app now has something to write: it sleeps, or was last noted as opened over a day ago. */
export const staleOpen = (app: { active: number; idle: number | null }, now: number) => app.idle !== null || app.active < now - DAY_MS;

export const idle: IdleCore = {
  async sweep(env, now) {
    // Once a day is enough for a limit counted in days, and this reads every app there is.
    if (!billingOn(env) || now % DAY_MS >= TICK_MS) return 0;
    // Every owner's apps at once: the tick knows no owner.
    const slept = await crossing(env, 'idle.sweep')
      .prepare(
        `UPDATE apps SET idle = ?1 WHERE idle IS NULL AND deleted IS NULL AND COALESCE(active, created) < ?2
           AND EXISTS (SELECT 1 FROM scripts s WHERE s.app_id = apps.id) AND ${planSql('apps.owner', '?1')} = 'free'`,
      )
      .bind(now, now - LIMITS.idle_days * DAY_MS)
      .run();
    return slept.meta.changes;
  },

  async wake(env, owner, appId, now) {
    const db = owned(env, owner);
    // The cursor moves in the same batch that wakes the app, before the tick can see it awake.
    await db.batch([
      db
        .prepare(`${SKIP} WHERE app_id = ?1 AND owner = ?2 AND EXISTS (SELECT 1 FROM apps WHERE id = ?1 AND owner = ?2 AND idle IS NOT NULL)`)
        .bind(appId, owner),
      db
        .prepare('UPDATE apps SET idle = NULL, active = ?3 WHERE id = ?1 AND owner = ?2 AND (idle IS NOT NULL OR active IS NULL OR active < ?4)')
        .bind(appId, owner, now, now - DAY_MS),
    ]);
  },
};
