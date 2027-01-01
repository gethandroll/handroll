import { AuthorizationError, CimdFetchError, type ConsentDescription } from '@cloudflare/workers-oauth-provider';
import { Hono } from 'hono';
import { generateCookie, getCookie } from 'hono/cookie';
import { html, raw } from 'hono/html';
import type { Context } from 'hono';
// The package ships its browser build only as a UMD file outside its export map, hence the path.
import webauthnBrowser from '../../node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js?raw';
import { jsonBody } from '../body';
import { ALL_TAKEN, CoreError, LIMITS, TERMS_VERSION, type Actor, type Reach, type SignupDoor } from '../contract';
import { MARK } from '../mark';
import { SENDS } from '../saved-apps';
import { approvals } from '../core/approvals';
import { SESSION_COOKIE, auth, requestOrigin, sha256Hex } from '../core/auth';
import { agentClient, demoKept } from '../core/counters';
import { ASKED_COOKIE, ASKED_OPTIONS, addOnce, askedFor } from '../core/demos';
import { asCoreError } from '../core/errors';
import { ownApps } from '../core/reach';
import { TOO_MANY, overLimit, tooManyHeaders } from '../core/ratelimit';
import { review, reviewMark } from '../core/review';
import { doorOf, signup } from '../core/signup';
import { GATE_LABELS } from '../headline';
import { CANNOT, INVITE_ONLY_LEAD, MAKE_ACCOUNT_BUTTON, PASSKEY_KEPT, RECOVERY_LEAD, USERNAME_RULE, WAITLIST_BUTTON } from '../../web/src/account-words';
import { REACH_STYLE, reachFields, type ReachApp } from '../reach-form';
import { isSharedClient, type AgentProps } from './grants';
import { oauthApi } from './routes';

type C = Context<{ Bindings: Env }>;

// The consent page at /oauth/authorize. Server-rendered; the library owns the request (a single-use handle
// bound to this browser by a cookie), the passkey session says who is answering.
export const consentRoutes = new Hono<{ Bindings: Env }>();

// The library's reasons are written for whoever built the agent, and some repeat what the request itself said (its
// response_type, for one), which anyone can put in a link. So no reason reaches the page: the owner reads a sentence
// of ours, and the reason goes to the log. These are the ones an owner can act on: the request is tied to another
// browser, or was already answered.
const SPENT = new Set([
  'Missing transaction handle',
  'This authorization was not started in this browser; start again',
  'This authorization belongs to a different browser session; start again',
  'This authorization expired or was already used; start again',
]);
consentRoutes.onError((error) => {
  if (error instanceof CimdFetchError) return problem(400, 'This agent could not be verified. Try connecting again from the agent.');
  if (!(error instanceof AuthorizationError)) throw error;
  console.warn(`consent refused: ${error.code}: ${error.description}`);
  return problem(
    400,
    SPENT.has(error.description)
      ? 'This page was opened in another browser or has already been used. Start again from the agent.'
      : 'Handroll could not go on with this connection. Start again from the agent.',
  );
});

consentRoutes.get('/oauth/webauthn.js', (c) =>
  c.body(webauthnBrowser, 200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }),
);

/** Ties the form to this session and this request: only a page we rendered for this session can know it. */
const csrfToken = (c: C, handle: string) => sha256Hex(`${getCookie(c, SESSION_COOKIE)}:${handle}`);

// Sumi on washi; vermilion on the sticky bar and the one action (Allow, Make an account or Sign in); errors amber. The error's '!'
// gets empty alternative text where the browser knows the syntax, so the alert is read as its message alone.
const STYLE = `
  :root {
    color-scheme: light dark;
    --bg: #f2ede1; --surface: #eae5d9; --surface-hover: #e3ddcf;
    --text: #1d1b19; --muted: #5d5a55; --line: #c7c3b9; --field-line: #857f76;
    --bar-bg: #c23a2b; --on-bar: #f2ede1; --bar-crease: #1d1b19;
    --action: #c23a2b; --on-action: #f2ede1; --action-hover: #a93224;
    --error-bg: #fbefc9; --error-rule: #d4a017; --error-icon: #a87400;
    --radius: 4px;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #171513; --surface: #22201d; --surface-hover: #2b2925;
      --text: #efe8d8; --muted: #aea99d; --line: #423f3a; --field-line: #726c63;
      --bar-crease: #171513;
      --action: #ec5a49; --on-action: #171513; --action-hover: #f07a6b;
    }
  }
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; font: 17px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--text); -webkit-text-size-adjust: 100%; }
  :focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
  a { color: var(--text); }
  .bar { position: sticky; top: 0; z-index: 2; background: var(--bar-bg); color: var(--on-bar); padding: 6px 16px; }
  .bar-in { max-width: 32rem; margin: 0 auto; display: flex; align-items: center; }
  .brand { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; font-weight: 700; font-size: 1.15rem; }
  .mark { display: block; flex: none; width: 20px; height: 28px; }
  .mark .paper { fill: var(--on-bar); }
  .mark .crease { fill: var(--bar-crease); }
  main { max-width: 32rem; margin: 2rem auto; padding: 0 1rem 3rem; }
  h1 { font-size: 1.6rem; line-height: 1.2; margin: 0 0 0.75rem; }
  p { margin: 0.75rem 0; }
  .note { color: var(--muted); font-size: 0.9rem; }
  .facts { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 1rem; margin: 1rem 0; }
  .facts > :first-child { margin-top: 0; }
  .facts > :last-child { margin-bottom: 0; }
  .facts ul { margin: 0.5rem 0 0.75rem; padding-left: 1.2rem; display: grid; gap: 0.35rem; }
  label { display: block; font-weight: 600; margin: 1.25rem 0 1rem; }
  input:is([type=text], [type=email]) { display: block; width: 100%; min-height: 48px; padding: 10px 12px; margin-top: 0.35rem; font: inherit; font-weight: 400; background: var(--surface); color: var(--text); border: 2px solid var(--field-line); border-radius: var(--radius); }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; margin: 1.25rem 0 0.75rem; }
  button { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 20px; font: inherit; font-weight: 600; border: 2px solid var(--text); border-radius: var(--radius); background: transparent; color: var(--text); cursor: pointer; }
  button:disabled { opacity: 0.55; cursor: default; }
  .under { margin: -0.5rem 0 1rem; }
  .check { display: flex; gap: 12px; align-items: flex-start; min-height: 44px; margin: 0.5rem 0; padding: 8px 0; font-weight: 400; }
  .check input { flex: none; width: 24px; height: 24px; margin: 0; accent-color: var(--text); }
  .second { border-top: 1px solid var(--line); margin-top: 1.75rem; padding-top: 1.25rem; }
  .second h2 { font-size: 1.1rem; margin: 0; }
  .code { padding: 12px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); font: 600 1.15rem/1.6 ui-monospace, monospace; overflow-wrap: anywhere; }
  h1:focus { outline: none; }
  .action, #allow { background: var(--action); border-color: var(--action); color: var(--on-action); }
  @media (hover: hover) {
    button:not(.action, #allow, :disabled):hover { background: var(--surface-hover); }
    button:is(.action, #allow):not(:disabled):hover { background: var(--action-hover); border-color: var(--action-hover); }
  }
  button:not(:disabled):active { transform: translateY(1px); }
  #out { margin: 0; }
  #out:not(:empty) { display: flex; gap: 10px; align-items: flex-start; margin: 1rem 0; padding: 10px 12px; border-left: 4px solid var(--error-rule); border-radius: var(--radius); background: var(--error-bg); color: #1d1b19; font-weight: 600; }
  #out:not(:empty)::before { content: '!'; content: '!' / ''; flex: none; display: grid; place-items: center; width: 1.4em; height: 1.4em; margin-top: 0.05em; border-radius: 50%; background: var(--error-icon); color: var(--error-bg); font-weight: 800; line-height: 1; }
`;

// What went wrong, in a sentence of ours, for both scripts below. Handroll's own refusals already say what to do next. A
// request that got no answer is the connection, not the passkey. The browser's and the library's wording, for a
// cancelled prompt or a passkey it could not use, is not for this page. A refusal within a second of asking (`asked`)
// means no prompt was shown, as inside another app's browser, which may not use passkeys. A SecurityError is the address.
const SAY = `${SENDS}
  const reach = (path, init) => sends(path, init).catch(() => { throw Object.assign(new Error(), { name: 'Offline' }); });
  const refused = (text) => Object.assign(new Error(text), { name: 'Refused' });
  // As on the join screen (web/src/signin.tsx): a browser with no passkeys at all is told before anything is sent.
  const capable = () => {
    if (!window.PublicKeyCredential) throw refused(${JSON.stringify(CANNOT)});
  };
  const say = (error, asked) => {
    const name = error && error.name;
    return name === 'Refused' ? error.message
      : name === 'Offline' ? 'Could not reach Handroll. Check your connection and try again.'
      : name === 'NotAllowedError' && Date.now() - asked < 1000 ? 'No passkey prompt opened. If this page is inside another app, open it in Safari or Chrome and try again.'
      : name === 'NotAllowedError' ? 'That was cancelled. Try again when you are ready.'
      : name === 'SecurityError' ? 'Passkeys do not work at this address. Start again from the agent, connected with the address in Settings.'
      : 'Your passkey could not be used here. Try again, or start again from the agent.';
  };
`;

// Allow is a second passkey touch, not a click: a signed-in tab left open, or a session cookie in the wrong hands,
// must not be enough to hand an agent everything. Deny stays a plain submit.
// Disabling the focused button while the passkey prompt is open drops focus to the page, so a failure hands focus back.
const ALLOW = `
  const form = document.getElementById('form');
  const button = document.getElementById('allow');
  const out = document.getElementById('out');
  // Enter in the name field would submit the form with its default button, Deny. It moves on to Allow instead.
  // An Enter that confirms an input method's text is left alone; Safari sends it after compositionend, as keyCode 229.
  form.elements.namedItem('name').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    button.focus();
  });
  // So would Enter on a box to tick or a choice. There it does nothing.
  for (const box of form.querySelectorAll('[type=checkbox], [type=radio]')) box.addEventListener('keydown', (event) => event.key === 'Enter' && event.preventDefault());
  const again = (text) => {
    button.disabled = false;
    button.focus();
    out.textContent = text;
  };
  button.addEventListener('click', async () => {
    out.textContent = '';
    button.disabled = true;
    let asked = 0; // a refusal within a second of asking means no prompt was shown, as inside another app's browser
    try {
      const answer = await reach('/oauth/consent/options', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ handle: form.elements.handle.value, csrf: form.elements.csrf.value }),
      });
      // A refusal from Handroll (401 or 403) already says what to do next; a fault does not, and its words are the server's.
      if (!answer.ok) return again(answer.status < 500 ? await answer.text() : 'Something went wrong. Try again.');
      const { challenge_id, options } = await answer.json();
      asked = Date.now();
      const response = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: options });
      form.elements.challenge_id.value = challenge_id;
      form.elements.assertion.value = JSON.stringify(response);
      const decision = document.createElement('input');
      Object.assign(decision, { type: 'hidden', name: 'decision', value: 'allow' });
      form.append(decision);
      form.submit();
    } catch (error) {
      again(say(error, asked));
    }
  });
`;

const SIGN_IN = `
  document.getElementById('signin').addEventListener('click', async () => {
    const out = document.getElementById('out');
    const button = document.getElementById('signin');
    out.textContent = '';
    button.disabled = true;
    const post = (path, body) => reach(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let asked = 0;
    try {
      capable();
      const answer = await post('/auth/login/options', {});
      // A refusal from Handroll (too many tries, say) carries its own sentence.
      if (!answer.ok) {
        const reply = await answer.json().catch(() => null);
        throw refused((reply && reply.error && reply.error.message) || 'Something went wrong. Try again.');
      }
      const { challenge_id, options, signal_unknown } = await answer.json();
      asked = Date.now();
      const response = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: options });
      // So does a refusal of the passkey: one this Handroll does not know cannot work if tried again.
      const done = await post('/auth/login/verify', { challenge_id, response });
      if (!done.ok) {
        const reply = await done.json().catch(() => null);
        // Where the server allows it, the device is told to stop offering a passkey this Handroll does not hold.
        if (signal_unknown && reply && reply.error && reply.error.reason === 'unknown_passkey' && window.PublicKeyCredential && PublicKeyCredential.signalUnknownCredential)
          await PublicKeyCredential.signalUnknownCredential({ rpId: options.rpId, credentialId: response.id }).catch(() => {});
        throw refused((reply && reply.error && reply.error.message) || 'That passkey was not accepted. Try again.');
      }
      location.reload();
    } catch (error) {
      button.disabled = false;
      button.focus();
      out.textContent = say(error, asked);
    }
  });
`;

const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js';

// Joining, on this very page: the calls and the browser check are the join screen's (web/src/account.tsx). The way back is
// a reload, so no address is carried along that a link could change. The recovery code is shown this once, before it.
const JOIN = `
  const join = document.getElementById('join');
  let token, answered, check;
  // What Cloudflare's check gives, or a promise of it while there is none.
  const awaitToken = () => { token = new Promise((resolve) => { answered = resolve; }); };
  awaitToken();
  // Cloudflare's check is loaded once someone starts the form, not for everyone who is signed out: most only sign in.
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    const script = document.createElement('script');
    script.src = '${TURNSTILE}';
    script.onload = () => {
      check = turnstile.render(document.getElementById('check'), { sitekey: join.dataset.sitekey, action: 'join', callback: (made) => { answered(made); token = made; } });
    };
    script.onerror = () => { started = false; answered(); awaitToken(); }; // a press loads it again, and waits for it
    document.head.append(script);
  };
  let touched = false;
  for (const kind of ['focusin', 'input']) join.addEventListener(kind, () => { if (!touched) start(); touched = true; });
  join.addEventListener('submit', async (event) => {
    event.preventDefault();
    const out = document.getElementById('out');
    const button = document.getElementById('make');
    const username = join.elements.username.value;
    const post = async (path, body) => {
      const answer = await reach(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (answer.ok) return answer.json();
      const { error = {} } = (await answer.json().catch(() => null)) || {};
      throw Object.assign(refused(error.message || 'Something went wrong. Try again.'), { status: answer.status, ...error, name: 'Refused' });
    };
    out.textContent = '';
    button.disabled = true;
    let asked = 0;
    try {
      capable();
      start();
      // Someone quick is ahead of the check. After ten seconds the server says that this browser was not checked.
      const passed = await Promise.race([token, new Promise((resolve) => setTimeout(resolve, 10000))]);
      const { challenge_id, options } = await post('/auth/join/options', { username, turnstile: passed });
      asked = Date.now();
      const response = await SimpleWebAuthnBrowser.startRegistration({ optionsJSON: options });
      const { recovery_code } = await post('/auth/join/verify', { username, challenge_id, response, terms: join.dataset.terms });
      document.getElementById('code').textContent = recovery_code.replace(/[^a-z0-9]/gi, '').match(/.{1,4}/g).join(' ');
      document.getElementById('start').hidden = true;
      const made = document.getElementById('made');
      made.hidden = false;
      made.querySelector('h1').focus();
      document.getElementById('copy').addEventListener('click', () =>
        navigator.clipboard.writeText(recovery_code).then(
          () => { document.getElementById('copied').textContent = 'Copied.'; },
          () => { document.getElementById('copied').textContent = 'Could not copy. Select the code and copy it.'; },
        ));
      document.getElementById('on').addEventListener('click', () => location.reload());
    } catch (error) {
      // Full, or closed, since the page loaded: the page as it is now says so.
      if (error.code === 'signup_full' || error.status === 404) return location.reload();
      // The token is spent, or was refused, so the next try waits for a fresh one.
      awaitToken();
      if (check) turnstile.reset(check);
      button.disabled = false;
      (error.field === 'username' ? join.elements.username : button).focus();
      out.textContent = say(error, asked);
    }
  });
`;

// The reviewer's sign-in, a username and a code, for a directory's reviewer who holds no passkey. As on the sign-in
// screen, its form shows once the heading is tapped five times: only a reviewer who was told of it has a use for it.
// No role and no key handler on the heading: the taps are a door, not a control.
const REVIEW_SIGN_IN = `
  const review = document.getElementById('review');
  let taps = 0;
  document.querySelector('h1').addEventListener('click', () => {
    if (++taps === 5) {
      review.hidden = false;
      review.elements.username.focus();
    }
  });
  review.addEventListener('submit', async (event) => {
    event.preventDefault();
    const out = document.getElementById('out');
    const button = document.getElementById('review-signin');
    out.textContent = '';
    button.disabled = true;
    try {
      const answer = await reach('/auth/review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: review.elements.username.value.trim(), code: review.elements.code.value }),
      });
      // A refusal (a wrong username or code, too many tries) carries its own sentence.
      if (!answer.ok) {
        const reply = await answer.json().catch(() => null);
        throw refused((reply && reply.error && reply.error.message) || 'Something went wrong. Try again.');
      }
      location.reload();
    } catch (error) {
      button.disabled = false;
      button.focus();
      out.textContent = say(error, 0);
    }
  });
`;

/** A Handroll page: the bar over `main`, with this response's own style. */
const shell = (nonce: string, title: string, main: unknown) =>
  html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#c23a2b" />
        <title>${title}</title>
        <style nonce="${nonce}">
          ${raw(STYLE + REACH_STYLE)}
        </style>
      </head>
      <body>
        <header class="bar">
          <div class="bar-in">
            <span class="brand">${MARK}Handroll</span>
          </div>
        </header>
        <main>${main}</main>
      </body>
    </html>`;

/**
 * The consent page and its failure pages, under a CSP that admits only this response's own style and scripts. `joins`:
 * someone can make an account on it, so it may load Cloudflare's browser check, as the join screen may.
 */
function respond(headers: Headers, nonce: string, title: string, main: unknown, status = 200, joins = false) {
  const check = 'https://challenges.cloudflare.com';
  headers.set(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'${joins ? ` ${check}; frame-src ${check}` : ''}; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  );
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  // Not no-referrer: under it Chromium posts the form with `Origin: null`, which the same-origin check refuses.
  headers.set('Referrer-Policy', 'same-origin');
  return new Response(shell(nonce, title, main).toString(), { status, headers });
}

/** A step of the flow that failed, on the same branded page, saying what to do next in a sentence of ours. */
function problem(status: number, text: string) {
  const main = html`<h1>That did not work</h1>
    <p>${text}</p>`;
  return respond(new Headers(), crypto.randomUUID(), 'That did not work', main, status);
}

/**
 * In place of the consent page when the account has no room for another agent. The code exchange would refuse it, but
 * only after Allow, and an agent's client need not show the owner why.
 */
function full(clientName: string) {
  const main = html`<h1>No room for another agent</h1>
    <p>You have ${LIMITS.user_agents} agents connected, which is the most one account may have, so <strong id="client">${clientName}</strong> cannot connect yet.</p>
    <p>Disconnect one in <a href="/settings" target="_blank">Settings</a>, under <strong>Who builds your apps</strong>, then <a href="">try again</a>.</p>`;
  return respond(new Headers(), crypto.randomUUID(), 'No room for another agent', main, 409);
}

/** What someone signed out may do here. `door`: whether they may make an account now. `site_key` is the browser check's. */
interface Entrance {
  door: SignupDoor;
  site_key: string;
  policies: boolean;
  reviewing: boolean;
}

type Asked = Awaited<ReturnType<typeof askedFor>>;

/**
 * The page for someone signed out. While sign-up is open, making an account comes first and signing in second, since a
 * directory sends strangers here; else signing in comes first, and then the waitlist. The account is made on this page,
 * which then loads again with its session, as signing in does.
 */
function entrance(nonce: string, who: unknown, { door, site_key, policies, reviewing }: Entrance, asked: Asked) {
  const open = door === 'open';
  const signIn = html`<div class="actions">
    <button type="button" id="signin" ${raw(open ? '' : 'class="action"')}>Sign in with passkey</button>
  </div>`;
  const review = reviewing
    ? html`<form id="review" hidden>
        <p>Enter the username and code you were given for reviewing Handroll.</p>
        <label
          >Username
          <input type="text" name="username" required autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"
        /></label>
        <label>Code <input type="text" name="code" required autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" /></label>
        <div class="actions">
          <button type="submit" id="review-signin">Reviewer sign-in</button>
        </div>
      </form>`
    : '';
  const out = html`<p id="out" role="alert"></p>`;
  const main = open
    ? html`<div id="start">
          <h1>Make an account to connect ${who}</h1>
          <p>
            Handroll keeps the apps your agent makes for you.
            ${asked ? html`A fresh <strong>${asked.demo.app.name}</strong> will be waiting in your account once it is connected.` : ''}
          </p>
          <form id="join" data-sitekey="${site_key}" data-terms="${TERMS_VERSION}">
            <label
              >Pick a username
              <input
                type="text"
                name="username"
                required
                autocomplete="username"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                aria-describedby="rule"
            /></label>
            <p class="note under" id="rule">${USERNAME_RULE}</p>
            <div id="check"></div>
            ${
              policies
                ? html`<label class="check"
                    ><input type="checkbox" required /><span
                      >I am 18 or older, accept the <a href="/terms" target="_blank">terms</a> and have read the
                      <a href="/privacy" target="_blank">privacy note</a>.</span
                    ></label
                  >`
                : ''
            }
            <div class="actions"><button id="make" class="action">${MAKE_ACCOUNT_BUTTON}</button></div>
            <p class="note">
              Your phone or computer asks for your fingerprint, face or screen lock. There is no email and no password. After that you decide whether to let
              the agent in.
            </p>
          </form>
          ${out}
          <section class="second">
            <h2>Already have an account?</h2>
            ${signIn} ${review}
          </section>
        </div>
        <div id="made" hidden>
          <h1 tabindex="-1">Your recovery code</h1>
          <p>${RECOVERY_LEAD}</p>
          <p class="code"><code id="code"></code></p>
          <div class="actions"><button type="button" id="copy">Copy code</button></div>
          <p class="note" id="copied" role="status"></p>
          <p>${PASSKEY_KEPT}</p>
          ${asked ? '' : html`<p class="note">Did you try an app in a demo? Ask your agent for it: “Add Check It from Handroll’s examples.”</p>`}
          <div class="actions"><button type="button" id="on" class="action">Continue</button></div>
        </div>`
    : html`<h1>Sign in to connect ${who}</h1>
        <p>An agent is asking to connect to your Handroll. Sign in with your passkey to decide.</p>
        ${signIn} ${review} ${out}
        <section class="second">
          <h2>New to Handroll?</h2>
          <form method="post" action="/waitlist">
            <p>${door === 'full' ? ALL_TAKEN : INVITE_ONLY_LEAD}</p>
            <label>Email <input type="email" name="email" required autocomplete="email" /></label>
            <div class="actions"><button>${WAITLIST_BUTTON}</button></div>
          </form>
        </section>`;
  return html`${main}
    <script nonce="${nonce}" src="/oauth/webauthn.js"></script>
    <script nonce="${nonce}">
      ${raw(SAY + SIGN_IN + (reviewing ? REVIEW_SIGN_IN : '') + (open ? JOIN : ''))}
    </script>`;
}

/**
 * The consent page, or what stands in front of it for someone signed out, an `Entrance`. `asks` is what the agent will
 * have to ask the owner first, from the owner's approval rules as they are now. `reviewer`: the session is the review
 * account's, so Allow takes the review code. `asked`: the app this browser asked for in a demo. Allow adds it, so the
 * form carries it: what is added is what the page the owner answered said, whatever the cookie holds by then.
 */
function page(
  details: ConsentDescription,
  headers: Headers,
  form: { handle: string; csrf: string; asks: string[]; reviewer: boolean; apps: ReachApp[]; reach: Reach } | Entrance,
  asked: Asked,
) {
  const nonce = crypto.randomUUID();
  // hono/html escapes every interpolated value; the client's name and redirect host are the client's own claims.
  const who = html`<strong id="client">${details.clientName}</strong>`;
  // A client that names itself with a metadata document is known by the domain that document is on. A registered
  // client is known only by what it says of itself.
  const from = details.clientDomain
    ? html`It is published by <strong id="domain">${details.clientDomain}</strong>.`
    : html`The name is what the agent calls itself; Handroll has not verified it.`;
  if ('door' in form) return respond(headers, nonce, 'Connect an agent to Handroll', entrance(nonce, who, form, asked), 200, form.door === 'open');
  // Ticked, since they asked for it in the demo, and theirs to untick: an agent may be let in without the app.
  const adds = asked
    ? html`<label class="check"
        ><input type="checkbox" name="demo" value="${asked.text}" checked /><span
          >Add a fresh <strong>${asked.demo.app.name}</strong>, the app you tried, to my apps</span
        ></label
      >`
    : '';
  // Starts from what this agent has now, when it is one connecting again, so an Allow out of habit gives it no more.
  const choice = reachFields(form.apps, form.reach);
  const body = html`<h1>Connect ${who} to Handroll?</h1>
        <p class="note">${from} It will send you back to <strong id="redirect">${details.redirectHost}</strong>.</p>
        ${
          details.redirectIsLoopback
            ? html`<p class="note" id="local"><strong>That is an app on this computer.</strong> Any program on it could be the one asking, whatever name it gives. Go on only if you just started connecting an agent here.</p>`
            : ''
        }
        <div class="facts">
          <p><strong>It can</strong> read and change the apps you let it reach, and build new ones.</p>
          ${
            form.asks.length
              ? html`<p><strong>It asks you first before:</strong></p>
                  <ul id="asks">
                    ${form.asks.map((ask) => html`<li>${ask}</li>`)}
                  </ul>`
              : html`<p><strong>It does not ask you first</strong>, because you turned off every approval.</p>`
          }
          <p>
            You can disconnect it anytime in Settings, under <strong>Who builds your apps</strong>. You choose what it asks about in Settings, under
            <strong>For builders</strong>.
          </p>
        </div>
        ${
          form.reviewer
            ? // The review account holds no passkey: its second proof is the review code, and Allow submits the form
              // itself. Enter in either field answers with Allow, the first button; Deny needs no code.
              html`<form method="post" action="/oauth/authorize" id="form">
                  <input type="hidden" name="handle" value="${form.handle}" />
                  <input type="hidden" name="csrf" value="${form.csrf}" />
                  ${choice} ${adds}
                  <label>Name this agent <input type="text" name="name" maxlength="60" value="${details.clientName}" /></label>
                  <label
                    >Review code
                    <input type="text" name="review_code" required autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"
                  /></label>
                  <div class="actions">
                    <button name="decision" value="allow" id="allow">Allow</button>
                    <button name="decision" value="deny" id="deny" formnovalidate>Deny</button>
                  </div>
                </form>
                <p class="note">Allow asks for the review code again.</p>`
            : html`<form method="post" action="/oauth/authorize" id="form">
                  <input type="hidden" name="handle" value="${form.handle}" />
                  <input type="hidden" name="csrf" value="${form.csrf}" />
                  ${choice} ${adds}
                  <input type="hidden" name="challenge_id" value="" />
                  <input type="hidden" name="assertion" value="" />
                  <label>Name this agent <input type="text" name="name" maxlength="60" enterkeyhint="done" value="${details.clientName}" /></label>
                  <div class="actions">
                    <button type="button" id="allow">Allow</button>
                    <button name="decision" value="deny" id="deny">Deny</button>
                  </div>
                </form>
                <p class="note">Allow asks for your passkey again.</p>
                <p id="out" role="alert"></p>
                <script nonce="${nonce}" src="/oauth/webauthn.js"></script>
                <script nonce="${nonce}">
                  ${raw(SAY + ALLOW)}
                </script>`
        }`;
  return respond(headers, nonce, 'Connect an agent to Handroll', body);
}

consentRoutes.get('/oauth/authorize', async (c) => {
  // A client named by a URL makes the Worker fetch that URL before anyone has signed in: limited like a registration.
  if (/^https:\/\//i.test(c.req.query('client_id') ?? '') && (await overLimit(c.env, c.req.raw, 'signup'))) return c.text(TOO_MANY, 429, tooManyHeaders);
  const api = oauthApi(c.env);
  const request = await api.parseAuthRequest(c.req.raw);
  const details = await api.describeConsent(request);
  const session = await auth.session(c.env, c.req.raw);
  const asked = await askedFor(c.env, getCookie(c, ASKED_COOKIE));
  if (!session) {
    const state = await signup.state(c.env);
    const entrance = { door: doorOf(state), site_key: c.env.TURNSTILE_SITE_KEY, policies: c.env.POLICIES === 'true', reviewing: review.enabled(c.env) };
    return page(details, new Headers(), entrance, asked);
  }
  const client = { owner: session.owner, clientId: request.clientId, redirectUri: request.redirectUri, shared: isSharedClient(request.clientId) };
  if (await auth.agentsFull(c.env, client)) return full(details.clientName);
  const consent = await api.beginConsent(request);
  // What waits is the owner's own approval rules.
  const gates = await approvals.gates(c.env, session.owner);
  const asks = GATE_LABELS.filter(([gate]) => gates[gate]).map(([, label]) => label);
  const [reach, apps] = await Promise.all([auth.replacedReach(c.env, client), ownApps(c.env, session.owner)]);
  const reviewer = review.enabled(c.env) && session.owner === c.env.REVIEW_OWNER;
  return page(details, consent.headers, { handle: consent.handle, csrf: await csrfToken(c, consent.handle), asks, reviewer, apps, reach }, asked);
});

// The challenge for the passkey touch behind Allow, bound to this consent request and this session's form.
consentRoutes.post('/oauth/consent/options', async (c) => {
  if (c.req.header('origin') !== requestOrigin(c.req.raw)) return c.text('Handroll refused a request from another site. Start again from the agent.', 403);
  const session = await auth.session(c.env, c.req.raw);
  if (!session) return c.text('You were signed out. Reload this page to sign in again.', 401);
  const body = await jsonBody(c);
  const handle = String(body.handle ?? '');
  if (!handle || body.csrf !== (await csrfToken(c, handle))) return c.text('This form is not from your session. Start again from the agent.', 403);
  const { challengeId, options } = await auth.assertionOptions(c.env, consentPurpose(handle), session.owner);
  return c.json({ challenge_id: challengeId, options });
});

const consentPurpose = (handle: string) => `consent:${handle}`;

consentRoutes.post('/oauth/authorize', async (c) => {
  if (c.req.header('origin') !== requestOrigin(c.req.raw))
    return problem(403, 'Handroll refused an answer sent from another site. Start again from the agent.');
  const session = await auth.session(c.env, c.req.raw);
  if (!session) return problem(401, 'You were signed out before you answered. Start again from the agent.');
  const form = await c.req.formData();
  const handle = String(form.get('handle') ?? '');
  if (form.get('csrf') !== (await csrfToken(c, handle))) return problem(403, 'This form is not from your session. Start again from the agent.');

  const api = oauthApi(c.env);
  if (form.get('decision') !== 'allow') {
    const denied = await api.denyConsent(c.req.raw, handle);
    denied.headers.append('Set-Cookie', FORGET);
    return leave(denied.headers, denied.headers.get('Location')!);
  }
  const untouched = () => problem(401, 'Allow needs a fresh touch of your passkey. Go back and try again.');
  let mark: string | undefined;
  if (form.has('review_code')) {
    // The review account holds no passkey: the review code is its second proof, and it is that account's alone.
    // Sent with any other session, or where the review sign-in is off, it is refused like a failed touch.
    const confirmed = await review.confirm(c.env, session.owner, form.get('review_code')).then(
      () => true,
      (error) => {
        if (error instanceof CoreError) return false;
        throw error;
      },
    );
    if (!confirmed) return untouched();
    mark = (await reviewMark(c.env)) ?? undefined;
  } else {
    // A fresh passkey touch, for this request, by the owner whose session this is.
    let assertion: unknown = null;
    try {
      assertion = JSON.parse(String(form.get('assertion') ?? 'null'));
    } catch {}
    const proof = await auth
      .verifyAssertion(c.env, String(form.get('challenge_id') ?? ''), consentPurpose(handle), assertion, requestOrigin(c.req.raw))
      .catch(() => null);
    if (!proof) return untouched();
    if (proof.owner !== session.owner) return problem(403, 'That passkey is not yours. Start again from the agent.');
  }
  const approved = await api.approveConsent(c.req.raw, handle, { scope: ['mcp'] });
  const { clientName, redirectHost } = await api.describeConsent(approved.request);
  const agentName = (String(form.get('name') ?? '').trim() || clientName).slice(0, 60);
  // The web app that opens with a first message typed, known by where the browser goes back: never by a name, which
  // the client picks and the owner can change.
  const opens = redirectHost === 'claude.ai' ? 'claude' : redirectHost === 'chatgpt.com' ? 'chatgpt' : null;
  // A form without the choice, from a page of before there was one, changes nothing: the agent keeps what it had.
  const client = {
    owner: session.owner,
    clientId: approved.request.clientId,
    redirectUri: approved.request.redirectUri,
    shared: isSharedClient(approved.request.clientId),
  };
  const asked = await askedFor(c.env, form.get('demo')); // nothing when the box was unticked
  const chosen = form.get('reach') === 'all' ? null : form.get('reach') === 'some' ? form.getAll('app').map(String) : await auth.replacedReach(c.env, client);
  // The agents row, and with it `agentId` in the props, is created when the client redeems the code (routes.ts).
  const { redirectTo } = await api.completeAuthorization({
    request: approved.request,
    userId: session.owner,
    metadata: { agentName },
    scope: ['mcp'],
    props: {
      owner: session.owner,
      agentName,
      opens,
      client: agentClient(clientName, redirectHost),
      redirectUri: approved.request.redirectUri,
      review: mark,
      // With the demo's app that is about to be added. It is left out when the code is redeemed if that failed.
      chosen: chosen && asked ? [...chosen, asked.id] : chosen,
    } satisfies AgentProps,
  });
  approved.headers.append('Set-Cookie', FORGET);
  return leave(approved.headers, redirectTo, asked ? await missed(c, session, asked) : '');
});

/** Either answer settles what a demo asked for: the next agent to connect is not offered it again. */
const FORGET = generateCookie(ASKED_COOKIE, '', { ...ASKED_OPTIONS, maxAge: 0 });

/** Adds the app that was asked for in a demo, and says why when it could not. The agent is connected either way. */
async function missed(c: C, session: Extract<Actor, { type: 'session' }>, { demo, id }: NonNullable<Asked>): Promise<string> {
  try {
    if (await addOnce(c.env, session, demo, id)) demoKept(c.env, demo.name);
    return '';
  } catch (error) {
    const known = asCoreError(error);
    if (!known) console.error('a demo was not added', error);
    return `${demo.app.name} was not added. ${known?.message ?? 'Something went wrong.'} You can add it later from ${demo.explore ? 'Explore in Handroll' : 'the page you tried it on'}.`;
  }
}

/**
 * Sends the browser back to the agent with a page that navigates, not a redirect. Chromium applies the consent
 * page's form-action to every redirect that follows the form, so a redirect would be blocked as soon as the
 * agent's callback forwards to another origin of its own. It is the same Handroll page as the others, for the
 * moment it shows, or for good where the script does not run and the link is the way on. With something to `say`
 * first, the person goes on by the link.
 */
function leave(headers: Headers, to: string, say = '') {
  const nonce = crypto.randomUUID();
  const title = say ? 'Your agent is connected' : 'Returning to your agent';
  headers.delete('Location');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`,
  );
  const main = html`<h1>${title}</h1>
    ${say ? html`<p role="alert">${say}</p>` : ''}
    <p><a id="continue" href="${to}">Continue to your agent</a></p>
    ${
      say
        ? ''
        : html`<script nonce="${nonce}">
            location.replace(document.getElementById('continue').href);
          </script>`
    }`;
  return new Response(shell(nonce, title, main).toString(), { headers });
}
