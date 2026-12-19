// The one-time week-one card: whether the super app shows it to an owner, and what it records when they answer it or
// dismiss it.
import { CoreError, type Instead, type Owner, type Pay, type WeekOneBody } from '../contract';
import { weekOneAnswer } from './counters';
import { directory } from './db';

const DAY_MS = 86_400_000;
const INSTEAD: readonly Instead[] = ['artifacts', 'sites', 'store_app', 'nothing', 'other'];
const PAY: readonly Pay[] = ['yes', 'maybe', 'no'];

/**
 * The owner `?1` may be asked at time `?2`: not removed, not yet asked, and on days 2 to 7 of their account, the UTC day
 * they joined being day 1. Both sides are whole UTC days since the epoch, so the card shows on the same days wherever
 * the owner is; D1 binds a number as REAL, hence the cast, without which the division would keep the fraction. `due`
 * and `answer` share it, so the card is never shown when an answer would be refused, nor the reverse.
 */
const OPEN = `id = ?1 AND week_one_asked IS NULL AND removed IS NULL AND CAST(?2 AS INTEGER) / ${DAY_MS} - created / ${DAY_MS} BETWEEN 1 AND 6`;

/** Whether `owner` is shown the card now. */
async function due(env: Env, owner: Owner, now: number): Promise<boolean> {
  return !!(await directory(env).prepare(`SELECT 1 FROM users WHERE ${OPEN}`).bind(owner, Math.floor(now)).first());
}

/** The body as one of the two shapes the card sends; anything else, extra keys included, is a 400. */
function checked(body: unknown): WeekOneBody {
  const bad = () =>
    new CoreError(400, 'bad_request', `Send {instead, pay} with instead one of ${INSTEAD.join(', ')} and pay one of ${PAY.join(', ')}, or {dismissed: true}`);
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw bad();
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b).sort().join(',');
  if (keys === 'dismissed' && b.dismissed === true) return { dismissed: true };
  if (keys === 'instead,pay' && INSTEAD.includes(b.instead as Instead) && PAY.includes(b.pay as Pay))
    return { instead: b.instead as Instead, pay: b.pay as Pay };
  throw bad();
}

/**
 * Records the owner's answer, or their dismissal, and counts it once. `body` is checked here. The one UPDATE both
 * claims the answer and checks the window, so of two posts at once only one changes the row and is counted; the other,
 * a later post, and a post outside days 2 to 7 are 409.
 */
async function answer(env: Env, owner: Owner, body: unknown, now: number): Promise<void> {
  const said = checked(body);
  const result = await directory(env).prepare(`UPDATE users SET week_one_asked = ?2 WHERE ${OPEN}`).bind(owner, Math.floor(now)).run();
  if (result.meta.changes !== 1) throw new CoreError(409, 'conflict', 'The week-one question is not open: it was answered already, or it is not asked today');
  if ('dismissed' in said) weekOneAnswer(env, owner, 'dismissed', 'dismissed');
  else weekOneAnswer(env, owner, said.instead, said.pay);
}

export const weekOne = { due, answer };
