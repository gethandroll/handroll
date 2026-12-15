// Product counters: one data point in Workers Analytics Engine each time someone signs up, makes, publishes or installs
// an app, runs a script, asks AI, or comes back on a new day. They answer "do people sign up, build, publish and come
// back?" and nothing else. A point carries the event's name, the owner's id and, where there is one, the app's id; a
// sign-up also carries the source: the label of the link the person arrived by (`?ref=producthunt`), a channel and
// never a person. Never an address, a referrer, a user agent, a country, a username or anything an app holds. The
// binding is optional: a Handroll without COUNTERS counts nothing, and a write that fails is dropped, so counting never fails or slows a request.
import type { Owner } from '../contract';

export type Counted = 'app_created' | 'app_published' | 'app_installed' | 'script_run' | 'ai_call' | 'active';

/** What a counter needs of the Worker's env: the dataset, when this Handroll has one. */
export type CountersEnv = { COUNTERS?: AnalyticsEngineDataset };

/**
 * One data point: `blob1` the event, `blob2` the app's id (empty when the event is the owner's), `index1` the owner's
 * id. Analytics Engine samples by index, so keying by owner keeps one owner's events together. `writeDataPoint` returns
 * at once and is not awaited.
 */
export function count(env: CountersEnv, event: Counted, owner: Owner, appId?: string) {
  try {
    env.COUNTERS?.writeDataPoint({ blobs: [event, appId ?? ''], indexes: [owner] });
  } catch (error) {
    console.warn('counter not written', event, error);
  }
}

/**
 * A sign-up, with the source the account joined from (`blob3`), or '' when it came by no `?ref=` link. Only the
 * sign-up carries it: the other events are split by source by matching their owner to this one.
 */
export function signedUp(env: CountersEnv, owner: Owner, source: string) {
  try {
    env.COUNTERS?.writeDataPoint({ blobs: ['signup', '', source], indexes: [owner] });
  } catch (error) {
    console.warn('counter not written', 'signup', error);
  }
}

const REF = /^[a-z0-9-]{1,32}$/;

/**
 * The `ref` the join screen sends, from its address's `?ref=`, as a source: up to 32 lowercase letters, digits and
 * hyphens, anything else `other`.
 */
export function refSource(ref: string) {
  const s = ref.trim().toLowerCase();
  return REF.test(s) ? s : 'other';
}

// The owners this isolate already counted as active today. A Worker runs in many isolates, so an owner can be counted
// more than once a day; the daily query counts distinct owners, which absorbs that. It only keeps writes rare.
let today = '';
const seen = new Set<Owner>();

/** The owner used Handroll today: in the super app, through an agent, or in one of their installed apps. */
export function active(env: CountersEnv, owner: Owner, now = Date.now()) {
  if (!env.COUNTERS) return;
  const day = new Date(now).toISOString().slice(0, 10);
  if (day !== today) {
    today = day;
    seen.clear();
  }
  if (seen.has(owner)) return;
  seen.add(owner);
  count(env, 'active', owner);
}
