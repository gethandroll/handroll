// What a preview shares with the code that runs it: the clock a dry run is given. Imported by hosting, scripts, core
// and mcp, so it holds no SQL and touches no binding.
import { CoreError, LIMITS } from './contract';

const DAY = 86_400_000;

/**
 * Script text that makes "now" read `offset` milliseconds from real time, in whatever it is put: a module of the
 * sandbox, a page's inline script, a service worker. `offset` is a JavaScript expression, evaluated at each ask, so a
 * run can carry its own. It replaces `Date` and gives `Intl.DateTimeFormat` and `Temporal.Now` (where they exist) the
 * shifted time when they are asked for "now". What is not "now" behaves as before: `new Date(x)`, `Date.parse`,
 * `Date.UTC`, `instanceof Date`, subclassing, and `format(date)`.
 */
export const clockShim = (offset: string): string => `(() => {
  const Real = globalThis.Date;
  const realNow = Real.now;
  const now = () => realNow.call(Real) + (${offset});
  Object.defineProperty(Real, 'now', { ...Object.getOwnPropertyDescriptor(Real, 'now'), value: { now() { return now(); } }.now });
  const Shifted = new Proxy(Real, {
    construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now()], newTarget),
    apply: () => new Real(now()).toString(),
  });
  Object.defineProperty(Real.prototype, 'constructor', { value: Shifted, writable: true, configurable: true });
  globalThis.Date = Shifted;

  const proto = globalThis.Intl && Intl.DateTimeFormat && Intl.DateTimeFormat.prototype;
  if (proto) {
    const format = Object.getOwnPropertyDescriptor(proto, 'format');
    const bound = new WeakMap();
    Object.defineProperty(proto, 'format', {
      ...format,
      get() {
        let f = bound.get(this);
        if (!f) {
          const real = format.get.call(this);
          f = (date) => real(date === undefined ? now() : date);
          Object.defineProperties(f, { name: { value: real.name, configurable: true }, length: { value: real.length, configurable: true } });
          bound.set(this, f);
        }
        return f;
      },
    });
    const parts = proto.formatToParts;
    proto.formatToParts = function formatToParts(date) { return parts.call(this, date === undefined ? now() : date); };
  }

  const T = globalThis.Temporal;
  if (T && T.Now) {
    const N = T.Now;
    const zoned = (zone) => T.Instant.fromEpochMilliseconds(now()).toZonedDateTimeISO(zone ?? N.timeZoneId());
    Object.assign(N, {
      instant: () => T.Instant.fromEpochMilliseconds(now()),
      zonedDateTimeISO: zoned,
      plainDateTimeISO: (zone) => zoned(zone).toPlainDateTime(),
      plainDateISO: (zone) => zoned(zone).toPlainDate(),
      plainTimeISO: (zone) => zoned(zone).toPlainTime(),
    });
  }
})();`;

const GIVE = 'Give at as a date and time with an offset or Z, such as 2026-12-25T07:00:00+01:00 or 2026-12-25T06:00:00Z.';
const AT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** `at`, a date and time with an offset or Z, as Unix milliseconds. 400 when it is not one, or is over `LIMITS.clock_days` from `now`. */
export function clockAt(at: string, now: number): number {
  const parts = typeof at === 'string' ? AT.exec(at) : null;
  const [year, month, day, hour, minute, second] = (parts ?? []).slice(1).map((n) => Number(n ?? 0));
  const real =
    parts && month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate() && hour < 24 && minute < 60 && second < 60;
  const time = real ? Date.parse(at) : NaN;
  if (Number.isNaN(time)) throw new CoreError(400, 'bad_request', `"${String(at).slice(0, 40)}" is not a date and time. ${GIVE}`);
  if (Math.abs(time - now) > LIMITS.clock_days * DAY)
    throw new CoreError(400, 'bad_request', `at is more than ${LIMITS.clock_days} days from now. Give a time within ${LIMITS.clock_days} days either way.`);
  return time;
}

/** The cookie that carries a played preview's clock to the preview host, and to no other host. */
export const RUN_COOKIE = '__Host-preview-run';

/**
 * The value of `RUN_COOKIE`: `<offset in ms>.<0 or 1>`, then `.read` for a page that may write nothing. The offset is
 * added to real time, so the page's clock moves at real speed. The second part says whether the play wants a service
 * worker. Known gap: the shim runs in the page alone, so a web worker the app starts itself reads real time.
 */
export const runCookie = (clock: number, worker: boolean, readOnly = false): string => `${clock}.${worker ? 1 : 0}${readOnly ? '.read' : ''}`;

const RUN_VALUE = /^(-?[1-9]\d*|0)\.([01])(\.read)?$/;

/**
 * What a request's run cookie asks for: no clock, no worker and writes allowed for none, a malformed one, an offset that
 * is not whole, and one past `LIMITS.clock_days` and one run's length. A page can add a second cookie of the name (a
 * partitioned one), so any copy that forbids writes does. Only the hosting layer's preview branch reads it. It
 * proves nothing and unlocks nothing: whoever holds a preview token can already write the scratch, and a forged cookie
 * changes only the times there, or stops writes. The live host never calls this.
 */
export function readRunCookie(req: Request): { clock: number; worker: boolean; readOnly: boolean } {
  const pairs = (req.headers.get('cookie') ?? '').split(';').map((p) => p.trim());
  const copies = pairs.filter((p) => p.startsWith(`${RUN_COOKIE}=`)).map((p) => RUN_VALUE.exec(p.slice(RUN_COOKIE.length + 1)));
  const match = copies[0];
  const readOnly = copies.some((copy) => copy?.[3] !== undefined);
  const clock = match ? Number(match[1]) : NaN;
  if (!match || !Number.isSafeInteger(clock) || Math.abs(clock) > LIMITS.clock_days * DAY + LIMITS.browser_run_ms) return { clock: 0, worker: false, readOnly };
  return { clock, worker: match[2] === '1', readOnly };
}
