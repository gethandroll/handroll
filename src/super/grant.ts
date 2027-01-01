import { Hono } from 'hono';
import { html, raw } from 'hono/html';
import { deleteCookie, getCookie } from 'hono/cookie';
import { CoreError, JOINED_COOKIE, joinedMark } from '../contract';
import { appHost } from '../host';
import { MARK } from '../mark';
import { SENDS } from '../saved-apps';
import { auth, originOf, sessionPasskey } from '../core/auth';
import { asCoreError } from '../core/errors';
import { checkGrant, grantApp, grantCodes, isAppAddress, isGrantPath } from '../core/grantcodes';
import { answerCoreError } from './errors';

// /grant: an app host with no cookie sends the browser here. A live session answers with a one-time code, back to the
// app's own host. The code is worth nothing without the `__Host-grant` cookie of the browser that started, and it only
// ever travels to the host built from the app's slug and its owner's username.
//
// Signed out, the browser goes to the same address without the state, where the super app's own sign-in is shown. Once
// signed in, that address opens the app's host again, which starts a new grant. So signing in may take longer than the
// cookie lives, and may be finished in another browser than the one the link opened in.
export const grantRoutes = new Hono<{ Bindings: Env }>();

grantRoutes.onError(answerCoreError);

const STYLE = `
  :root {
    color-scheme: light dark;
    --bg: #f2ede1; --text: #1d1b19; --muted: #5d5a55;
    --bar-bg: #c23a2b; --on-bar: #f2ede1; --bar-crease: #1d1b19;
    --action: #c23a2b; --on-action: #f2ede1; --action-hover: #a93224;
    --error-bg: #fbefc9; --error-rule: #d4a017; --error-icon: #a87400;
    --radius: 4px;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #171513; --bar-crease: #171513; --text: #efe8d8; --muted: #aea99d; --action: #ec5a49; --on-action: #171513; --action-hover: #f07a6b; }
  }
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; font: 17px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--text); -webkit-text-size-adjust: 100%; }
  :focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
  .bar { background: var(--bar-bg); color: var(--on-bar); padding: 6px 16px; }
  .bar-in { max-width: 26rem; margin: 0 auto; min-height: 44px; display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 1.15rem; }
  .mark { display: block; flex: none; width: 20px; height: 28px; }
  .mark .paper { fill: var(--on-bar); }
  .mark .crease { fill: var(--bar-crease); }
  main { max-width: 26rem; margin: 2rem auto; padding: 0 1rem 3rem; text-align: center; }
  h1 { font-size: 1.6rem; line-height: 1.2; margin: 0 0 0.75rem; }
  .note { color: var(--muted); font-size: 0.95rem; }
  button { min-height: 48px; padding: 0 20px; font: inherit; font-weight: 600; border: 2px solid var(--action); border-radius: var(--radius); background: var(--action); color: var(--on-action); cursor: pointer; }
  button:disabled { opacity: 0.55; cursor: default; }
  @media (hover: hover) { button:not(:disabled):hover { background: var(--action-hover); border-color: var(--action-hover); } }
  button:not(:disabled):active { transform: translateY(1px); }
  .join { text-align: left; overflow-wrap: anywhere; }
  .join img { display: block; width: 64px; height: 64px; border-radius: 14px; }
  .join h1 { margin-top: 1rem; }
  .join button, .alt { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 48px; padding: 0 20px; font: inherit; font-weight: 600; }
  .alt { color: var(--text); text-decoration: none; border: 2px solid var(--text); border-radius: var(--radius); }
  #out:not(:empty) { display: flex; gap: 10px; align-items: flex-start; margin: 1rem 0; padding: 10px 12px; text-align: left; border-left: 4px solid var(--error-rule); border-radius: var(--radius); background: var(--error-bg); color: #1d1b19; font-weight: 600; }
  #out:not(:empty)::before { content: '!'; content: '!' / ''; flex: none; display: grid; place-items: center; width: 1.4em; height: 1.4em; margin-top: 0.05em; border-radius: 50%; background: var(--error-icon); color: var(--error-bg); font-weight: 800; line-height: 1; }
`;

// The button carries the request in data attributes, so nothing the caller sent is ever read as script.
const CONFIRM = `
  const button = document.getElementById('confirm');
  const out = document.getElementById('out');
  const post = (path, body) => sends(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw Object.assign(new Error(), { name: 'Offline' }); });
  const refused = async (res, text) => { const reply = await res.json().catch(() => null); return Object.assign(new Error((reply && reply.error && reply.error.message) || text), { name: 'Refused' }); };
  button.addEventListener('click', async () => {
    const { options: optionsPath, finish, request } = button.dataset;
    const asks = JSON.parse(request);
    out.textContent = '';
    button.disabled = true;
    let asked = 0;
    try {
      const options = await post(optionsPath, asks);
      if (!options.ok) throw await refused(options, 'Something went wrong. Try again.');
      const { challenge_id, options: optionsJSON } = await options.json();
      asked = Date.now();
      const response = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON });
      const done = await post(finish, { ...asks, challenge_id, response });
      if (!done.ok) throw await refused(done, 'That passkey was not accepted. Try again.');
      location.replace((await done.json()).location);
    } catch (error) {
      const name = error && error.name;
      out.textContent = name === 'Refused' ? error.message
        : name === 'Offline' ? 'Could not reach Handroll. Check your connection and try again.'
        : name === 'NotAllowedError' && Date.now() - asked < 1000 ? 'No passkey prompt opened. If this page is inside another app, open it in Safari or Chrome and try again.'
        : name === 'NotAllowedError' ? 'That was cancelled. Try again when you are ready.'
        : 'Your passkey could not be used here. Try again.';
      button.disabled = false;
      button.focus();
    }
  });
`;

/**
 * A button that asks for a passkey and goes on to an app: it posts `request` to `options` for a challenge, then the same
 * with the passkey's answer to `finish`, and follows the `location` that answers. Goes on a page of `respond`, once.
 */
export const passkeyStep = (nonce: string, label: string, options: string, finish: string, request: Record<string, string>) =>
  html`<p><button id="confirm" type="button" data-options="${options}" data-finish="${finish}" data-request="${JSON.stringify(request)}">${label}</button></p>
<p id="out" role="alert"></p>
<script nonce="${nonce}" src="/oauth/webauthn.js"></script>
<script nonce="${nonce}">${raw(SENDS + CONFIRM)}</script>`;

/** A page of the Worker's own, outside the super app, under its own policy: this response's style and scripts, and images from here only. `head` is what its head has besides. */
export function respond(nonce: string, title: string, main: unknown, status: 200 | 400 | 403 | 404, head: unknown = '') {
  const body = html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#c23a2b">
<title>${title}</title>
${head}
<style nonce="${nonce}">${raw(STYLE)}</style>
</head>
<body><header class="bar"><div class="bar-in">${MARK}Handroll</div></header><main>${main}</main></body>
</html>`;
  return new Response(body.toString(), {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
      'Cache-Control': 'no-store',
      // Not no-referrer: under it a same-origin POST carries `Origin: null`, which the same-origin check refuses.
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Opener-Policy': 'same-origin',
    },
  });
}

/** A page that says why it cannot go on. */
export const problem = (status: 400 | 403 | 404, text: unknown) =>
  respond(crypto.randomUUID(), 'Handroll', html`<h1>That did not work</h1><p>${text}</p>`, status);

grantRoutes.get('/grant', async (c, next) => {
  const { slug = '', user = '', state, path = '', joined } = c.req.query(); // a missing one fails its check below
  try {
    if (!isAppAddress(slug, user) || !isGrantPath(path)) throw new Error('not an address');
    if (state !== undefined) checkGrant(state, path);
  } catch {
    return problem(400, 'That link is not right. Open the app again.');
  }
  const to = (location: string) => {
    c.header('Cache-Control', 'no-store');
    return c.redirect(location, 302);
  };
  // Through the context, as `to` is: a cookie cleared below is not sent with a Response made by hand.
  const missing = (text: unknown) => {
    const answer = problem(404, text);
    return c.newResponse(answer.body, answer);
  };
  const session = await auth.session(c.env, c.req.raw);
  if (joined !== undefined) {
    // The app's cookie may be someone else's, and only whoever just joined this app in this browser may replace it, once.
    // Anyone else goes to the app as it is, so a link cannot change who is in it. Without a state no code can follow, so
    // the mark is kept for the step that has one.
    const app = originOf(appHost(c.env, slug, user));
    if (state === undefined || !session || getCookie(c, JOINED_COOKIE) !== joinedMark(app, session.owner)) return to(`${app}/`);
    deleteCookie(c, JOINED_COOKIE, { secure: true, path: '/' });
  }
  // No one is known yet, so nothing is read: the answers are the same for every address of this shape.
  if (!session) return state === undefined ? next() : to(`/grant?${new URLSearchParams({ slug, user, path })}`);
  try {
    if (state === undefined) {
      const app = await grantApp(c.env, slug, user, session.owner);
      if (!app) throw new CoreError(404, 'not_found', 'No app here');
      return to(app.origin + path);
    }
    // The code goes out at once, to the app's own host only.
    const who = { owner: session.owner, id: (await sessionPasskey(c.env, c.req.raw)) ?? session.owner };
    return to(await grantCodes.issue(c.env, who, slug, user, state, path));
  } catch (error) {
    if (asCoreError(error)?.status !== 404) throw error;
    if (user === session.username) return missing(`You have no app called ${slug}.`);
    // Someone with two accounts may have signed in to the other one. The words hold whether the app exists or not.
    return missing(
      html`No app here for the account you are signed in to${session.username && `, ${session.username}`}. If you have another account, sign out in <a href="/settings">Settings</a>, then open the app again.`,
    );
  }
});
