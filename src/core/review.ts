import { CoreError, type ReviewCore } from '../contract';
import { directory } from './db';

// The review account's sign-in: a username and a code, for the one account a deployment names. An app store's reviewer
// can hold no passkey, and an invite works once. Off unless the deployment sets both REVIEW_OWNER and REVIEW_CODE.

/** Every refusal is this one answer, so nothing tells a wrong code from a wrong username or an account that is gone. */
export const noReviewer = () => new CoreError(404, 'not_found', 'That username and code do not match.');

const sha256 = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/** Case, spaces and dashes do not matter when a code is typed. */
const normalised = (code: string) => code.toLowerCase().replace(/[\s-]/g, '');

/** Hashed, so the comparison sees equal lengths. */
const codeDigest = (code: string) => sha256(normalised(code));

/**
 * What the review code and the account it opens are now, as a hex SHA-256, or null while review is off. A session or an
 * agent that the code opened keeps the mark it was made under, so it ends when the code or the account changes. The
 * pair is joined as JSON, so no two pairs make the same text.
 */
export async function reviewMark(env: Env) {
  const { REVIEW_OWNER, REVIEW_CODE } = env;
  if (!REVIEW_OWNER || !REVIEW_CODE) return null;
  return [...(await sha256(JSON.stringify([REVIEW_OWNER, normalised(REVIEW_CODE)])))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The cast: tsconfig has no "lib", so `crypto` resolves to the DOM type, which lacks the Workers-only timingSafeEqual.
const subtle = crypto.subtle as unknown as { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean };

/** Whether `code` is the review code, as `signIn` takes it typed. */
async function isCode(set: string, code: unknown) {
  if (typeof code !== 'string' || !code) return false;
  const [typed, wanted] = await Promise.all([codeDigest(code), codeDigest(set)]);
  return subtle.timingSafeEqual(typed, wanted);
}

export const review: ReviewCore = {
  enabled: (env) => !!env.REVIEW_OWNER && !!env.REVIEW_CODE,

  // The account is the one REVIEW_OWNER names by id, under the username it has now. So once it is removed, or its
  // released name is taken by a new account, the code opens nothing. It is never the admin, and not while suspended.
  async signIn(env, { username, code }) {
    const { REVIEW_OWNER, REVIEW_CODE } = env;
    if (!REVIEW_OWNER || !REVIEW_CODE || typeof username !== 'string' || !username) throw noReviewer();
    if (!(await isCode(REVIEW_CODE, code))) throw noReviewer();
    const row = await directory(env)
      .prepare('SELECT 1 FROM users WHERE id = ? AND username = ? AND admin = 0 AND suspended IS NULL AND removed IS NULL')
      .bind(REVIEW_OWNER, username)
      .first();
    if (!row) throw noReviewer();
    return { owner: REVIEW_OWNER };
  },

  // Allow on the consent page, where this account has no passkey to touch. The account is checked before the code, so
  // a session of any other account learns nothing of it; it must still be live, as at sign-in.
  async confirm(env, owner, code) {
    const { REVIEW_OWNER, REVIEW_CODE } = env;
    if (!REVIEW_OWNER || !REVIEW_CODE || owner !== REVIEW_OWNER) throw noReviewer();
    if (!(await isCode(REVIEW_CODE, code))) throw noReviewer();
    const row = await directory(env)
      .prepare('SELECT 1 FROM users WHERE id = ? AND admin = 0 AND suspended IS NULL AND removed IS NULL')
      .bind(REVIEW_OWNER)
      .first();
    if (!row) throw noReviewer();
  },
};
