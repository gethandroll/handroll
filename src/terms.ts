// The change to the terms or the privacy note that people are told of before it takes effect, and the rules for the day
// it starts. That day is the variable TERMS_START: "" while the change is closed, a day such as "2027-01-08" for 12:00
// UTC on it, or "open" where there is nobody to give notice to. The release check reads this file with Node alone, so it
// imports nothing and holds only syntax that Node can strip.

export type TermsChange = {
  /** `TERMS_VERSION` of the pages that first showed the day it starts. Who accepted an older version is told. */
  version: string;
  /** What the notice says until it starts, and from then on, given the day as "January 8, 2027". */
  before: (day: string) => string;
  after: (day: string) => string;
};

/**
 * Null while nothing material is changing. A change stays here once it has started, for people who come back late, until
 * the next one takes its place; by then nothing may ask `started` for the old one any more.
 *
 * While there is one, both pages have a line with the id `starts` under their version: with the day in a `<time>` once it
 * is set, and until then saying that the words do not apply yet.
 */
export const TERMS_CHANGE: TermsChange | null = {
  version: '2026-12-27',
  before: (day) =>
    `From ${day}, Handroll has paid plans. Your account gets Pro free until January 5, 2028. The terms and privacy note change on that day to cover it.`,
  after: (day) => `Handroll now has paid plans. Your account has Pro free until January 5, 2028. The terms and privacy note changed on ${day} to cover it.`,
};

/** Full days between telling people and the change. */
export const NOTICE_DAYS = 3;

/** When a TERMS_START that is a day starts. Null for any other, a day no calendar has among them. */
export function startOf(start: string): number | null {
  const at = /^\d{4}-\d\d-\d\d$/.test(start) ? Date.parse(`${start}T12:00:00Z`) : NaN;
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(start) ? at : null;
}

/** Whether the change is in effect. What it opens asks this, so that it opens by itself. */
export function started(start: string, now: number): boolean {
  const at = startOf(start);
  return start === 'open' || (at !== null && now >= at);
}

/** The notice's words now, or null when there is no day to tell. */
export function says(change: TermsChange, start: string, now: number): string | null {
  const at = startOf(start);
  if (at === null) return null;
  const day = new Date(at).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  return started(start, now) ? change.after(day) : change.before(day);
}
