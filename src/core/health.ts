import { crossing, directory } from './db';
import { push } from './push';
import { signup } from './signup';

/** One read from D1. It names no table, so the directory handle passes it. Rejects when D1 does not answer. */
export async function readDb(env: Env): Promise<void> {
  await directory(env).prepare('SELECT 1').first();
}

const GB = 1e9;

/**
 * The sizes of the shared D1 its operator is told of, in time to act: D1 stops taking writes at 10 GB, and no setting
 * raises that. Each makes its own error on a line of its own, so that Workers Issues, which groups errors, has a
 * different stack for each and does not count the second as one more of the first.
 */
const MARKS: { gb: number; error: (held: string) => Error }[] = [
  {
    gb: 1,
    error: (held) => new Error(`The database holds ${held} GB and takes no writes at 10 GB: begin building the stores that people's data will move to`),
  },
  {
    gb: 3,
    error: (held) => new Error(`The database holds ${held} GB and takes no writes at 10 GB: begin moving people's data out of it to stores of their own`),
  },
];

/**
 * Logs an error unless its row says it was logged before. The row is written after, so a run that ends in between, or a
 * reply of D1 that is lost, can only make the error come twice and never lose it.
 */
async function tell(env: Env, counter: string, day: string, error: () => Error): Promise<void> {
  const db = crossing(env, 'health.size');
  if (await db.prepare("SELECT 1 FROM usage WHERE app_id = 'all' AND day = ? AND counter = ?").bind(day, counter).first()) return;
  console.error('the size of D1', error());
  await db.prepare("INSERT OR IGNORE INTO usage (app_id, day, counter, n) VALUES ('all', ?, ?, 1)").bind(day, counter).run();
}

/**
 * Tells the admin's devices something, once for each `counter`. The row is taken first, so of two ticks at once one tells, and given back
 * when no push service took the notification, so an admin who could not be reached is told at a later tick.
 */
async function notifyAdmin(env: Env, counter: string, title: string, body: string): Promise<void> {
  const db = crossing(env, 'health.size');
  const taken = await db.prepare("INSERT OR IGNORE INTO usage (app_id, day, counter, n) VALUES ('all', 'once', ?, 1)").bind(counter).run();
  if (!taken.meta.changes) return;
  const { results } = await db.prepare('SELECT id FROM users WHERE admin = 1 AND removed IS NULL').all<{ id: string }>();
  let sent = 0;
  try {
    for (const { id } of results) sent += (await push.send(env, id, null, { title, body, url: '/admin' })).sent;
  } finally {
    if (!sent) await db.prepare("DELETE FROM usage WHERE app_id = 'all' AND day = 'once' AND counter = ?").bind(counter).run();
  }
}

export const health = {
  /**
   * From the cron: logs an error and tells the admin's devices the first time D1 is found to hold each of `MARKS`,
   * and logs an error once a UTC day while D1 does not say what it holds. Every
   * answer of D1 carries its size, so a small database costs one query that reads no row.
   */
  async watchSize(env: Env, now: number): Promise<void> {
    const size: unknown = (await directory(env).prepare('SELECT 1').run()).meta.size_after;
    if (typeof size !== 'number') {
      const missing = () => new Error('D1 answered a query without its size (meta.size_after), so nothing warns before the database is full at 10 GB');
      return tell(env, 'd1_size', new Date(now).toISOString().slice(0, 10), missing);
    }
    // The day of a mark's row is a word, which sorts after every date, so the pruning of old counts leaves it.
    const held = (size / GB).toFixed(1);
    const passed = MARKS.filter(({ gb }) => size >= gb * GB);
    for (const { gb, error } of passed) await tell(env, `d1_gb:${gb}`, 'once', () => error(held));
    // The pushes last: one that fails leaves no error unsaid.
    for (const { gb } of passed)
      await notifyAdmin(env, `d1_told:${gb}`, `The database holds ${held} GB`, 'It takes no more writes at 10 GB. See in Admin who joined lately.');
  },

  /** From the cron: tells the admin's devices once when four fifths of the present number of spots are taken, and once when all are. */
  async watchSpots(env: Env): Promise<void> {
    const { spots, taken } = await signup.state(env);
    if (taken >= spots)
      await notifyAdmin(env, `spots_all:${spots}`, `All ${spots} spots are taken`, 'New people get the waitlist. Raise the number in Admin to let more in.');
    else if (taken >= 0.8 * spots)
      await notifyAdmin(env, `spots_most:${spots}`, `${taken} of ${spots} spots are taken`, 'Raise the number in Admin to let more people in.');
  },
};
