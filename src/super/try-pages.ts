import { Hono } from 'hono';
import { html, raw } from 'hono/html';
import { jsonBody } from '../body';
import { CoreError, SECRET_PURPOSE, type Actor } from '../contract';
import { auth, requestOrigin } from '../core/auth';
import { asCoreError } from '../core/errors';
import { overLimit, tooMany } from '../core/ratelimit';
import { tryPages } from '../core/try-pages';
import { asAdmin, isAdmin } from '../core/users';
import { answerCoreError } from './errors';
import { problem, respond } from './grant';

// /try-pages: where an account with the role asks for one of its apps to be at /try/<name>, and where an admin looks at
// what waits, lets it through and takes it down. Written by the Worker, as /reach is, so the super app's script holds no
// more than the link to it. What opens a page to strangers takes a touch of the admin's passkey, which the answer asks for.
export const tryPageRoutes = new Hono<{ Bindings: Env }>();

tryPageRoutes.onError(answerCoreError);

type Session = Extract<Actor, { type: 'session' }>;

const STYLE = `
  main { text-align: left; overflow-wrap: anywhere; }
  main a { color: inherit; }
  h2 { font-size: 1.2rem; margin: 2rem 0 0.25rem; }
  h1:focus { outline: none; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { padding: 0.9rem 0; border-top: 1px solid var(--muted); }
  li p { margin: 0 0 0.6rem; }
  .acts { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; }
  .acts a { display: inline-flex; align-items: center; min-height: 48px; }
  .quiet { background: none; color: var(--text); border-color: var(--muted); }
  @media (hover: hover) { .quiet:not(:disabled):hover { background: none; border-color: var(--text); } }
  label { display: block; margin: 0.75rem 0; font-weight: 600; }
  input, select { display: block; width: 100%; min-height: 48px; margin-top: 0.25rem; padding: 0 12px; font: inherit; color: var(--text); background: var(--bg); border: 2px solid var(--muted); border-radius: var(--radius); }
`;

const SEND = `
  const out = document.getElementById('out');
  const say = (text) => Object.assign(new Error(text), { name: 'Refused' });
  const send = async (body) => {
    const answer = await fetch('/try-pages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .catch(() => { throw say('Could not reach Handroll. Check your connection and try again.'); });
    const reply = await answer.json().catch(() => null);
    if (!answer.ok) throw say((reply && reply.error && reply.error.message) || 'Something went wrong. Try again.');
    return reply;
  };
  document.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter || event.target.querySelector('button');
    const body = Object.fromEntries(new FormData(event.target));
    out.textContent = '';
    button.disabled = true;
    let asked = 0;
    try {
      let reply = await send(body);
      if (reply.options) {
        asked = Date.now();
        const response = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: reply.options });
        reply = await send({ ...body, challenge_id: reply.challenge_id, response });
      }
      location.reload();
    } catch (error) {
      const name = error && error.name;
      out.textContent = name === 'Refused' ? error.message
        : name === 'NotAllowedError' && Date.now() - asked < 1000 ? 'No passkey prompt opened. If this page is inside another app, open it in Safari or Chrome and try again.'
        : name === 'NotAllowedError' ? 'That was cancelled, so nothing was changed.'
        : 'Your passkey could not be used here, so nothing was changed. Try again.';
      out.scrollIntoView({ block: 'center' });
      button.disabled = false;
      button.focus();
    }
  });
`;

/** One press: a form with what it sends. `of` is read out after the button's words, so two buttons never sound the same. */
const press = (words: string, of: string, fields: Record<string, string | number>, quiet = true) =>
  html`<form>${Object.entries(fields).map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}">`)}<button aria-label="${`${words}: ${of}`}"${quiet ? raw(' class="quiet"') : ''}>${words}</button></form>`;

const none = (text: string) => html`<p class="note">${text}</p>`;

async function askPart(env: Env, session: Session) {
  const pages = await tryPages.mine(env, session);
  return html`<h2>Your pages</h2>
    ${pages.length ? html`<ul>${pages.map((p) => html`<li><p><strong>/try/${p.name}</strong><br>${p.app}, version ${p.version}. ${p.state === 'live' ? 'Live.' : 'Waits for an admin.'}</p></li>`)}</ul>` : none('None yet.')}
    <h2>Ask for a page</h2>
    <p class="note">The app's published version, with the records in its sample.json, for anyone to use. Every file in that version becomes public, so put nothing of anyone's in it. A new version is asked for again.</p>
    <form>
      <input type="hidden" name="do" value="ask">
      <label>App, by the name in its address <input name="app" required autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <label>Address after /try/ <input name="name" required autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <p><button>Ask</button></p>
    </form>`;
}

async function adminPart(env: Env, session: Session) {
  const { pages, accounts, names } = await tryPages.all(env, session);
  const about = (p: (typeof pages)[number]) =>
    html`<p><strong>/try/${p.name}</strong><br>${p.app}, version ${p.version}, by ${p.username || 'a removed account'}.</p>`;
  const waiting = pages.filter((p) => p.state === 'waiting');
  const live = pages.filter((p) => p.state === 'live');
  return html`<h2>Waiting for you</h2>
    ${
      waiting.length
        ? html`<p class="note">Look at each one first. Your yes is for what it shows you now: its code can tell this look from the public page.</p>
          <ul>${waiting.map(
            (p) => html`<li>${about(p)}
              ${p.stands ? '' : none('Its app or account is gone, so it cannot go live.')}
              <div class="acts">
                ${p.stands ? html`<a href="/try-pages/look/${p.id}" target="_blank" rel="noopener noreferrer" aria-label="Look at it: /try/${p.name}">Look at it</a>${press('Make it public', `/try/${p.name}`, { do: 'approve', id: p.id }, false)}` : ''}
                ${press('Refuse', `/try/${p.name}`, { do: 'end', id: p.id })}
              </div></li>`,
          )}</ul>`
        : none('Nothing waits.')
    }
    <h2>Live</h2>
    ${
      live.length
        ? html`<ul>${live.map(
            (p) => html`<li>${about(p)}
              ${p.stands ? '' : none('Not served now: its app was removed.')}
              <div class="acts">
                ${p.stands ? html`<a href="/try/${p.name}" target="_blank" rel="noopener noreferrer" aria-label="Open it: /try/${p.name}">Open it</a>` : ''}
                ${press('Take it down', `/try/${p.name}`, { do: 'end', id: p.id })}
              </div></li>`,
          )}</ul>`
        : none('No page is live.')
    }
    ${
      names.length
        ? html`<h2>Addresses kept</h2>
          <p class="note">Each still belongs to the app that was there. Another app at the address could read what visitors left in their browsers.</p>
          <ul>${names.map((name) => html`<li><p><strong>/try/${name}</strong></p>${press('Let another app have it', `/try/${name}`, { do: 'free', name })}</li>`)}</ul>`
        : ''
    }
    <h2>Who may ask</h2>
    ${
      accounts.length
        ? html`<ul>${accounts.map(
            ({
              username,
              role,
            }) => html`<li><p><strong>${username}</strong><br>${role === 2 ? 'Its pages go live without asking you. You are told each time.' : 'Each page waits for you.'}</p>
              <div class="acts">
                ${role === 2 ? press('Ask me each time', username, { do: 'role', username, role: 1 }) : press('Stop asking me', username, { do: 'role', username, role: 2 })}
                ${press('End this and all its pages', username, { do: 'role', username, role: 0 })}
              </div></li>`,
          )}</ul>`
        : none('No account may.')
    }
    <form>
      <input type="hidden" name="do" value="role"><input type="hidden" name="role" value="1">
      <label>Let an account ask, by its username <input name="username" required autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <p class="note">Only an account that Handroll's own agents use: strangers will run its code.</p>
      <p><button>Let it ask</button></p>
    </form>`;
}

const noPage = () => problem(404, 'No such page.');

tryPageRoutes.get('/try-pages', async (c) => {
  const session = await auth.session(c.env, c.req.raw);
  if (!session) return noPage();
  const [admin, role] = await Promise.all([isAdmin(c.env, session.owner), tryPages.roleOf(c.env, session.owner)]);
  if (!admin && !role) return noPage();
  const nonce = crypto.randomUUID();
  const main = html`<style nonce="${nonce}">${raw(STYLE)}</style>
    <h1>Try pages</h1>
    <p>An app at /try/ is for anyone to use, with no account.</p>
    <p id="out" role="alert"></p>
    ${admin ? await adminPart(c.env, session) : ''}
    ${role ? await askPart(c.env, session) : ''}
    <p><a href="${admin ? '/admin' : '/'}">Back to Handroll</a></p>
    <script nonce="${nonce}" src="/oauth/webauthn.js"></script>
    <script nonce="${nonce}">${raw(SEND)}</script>`;
  return respond(nonce, 'Try pages · Handroll', main, 200);
});

// Opened in a tab of its own. It changes nothing but which address the waiting page answers on.
tryPageRoutes.get('/try-pages/look/:id', async (c) => {
  const session = await auth.session(c.env, c.req.raw);
  if (!session) return noPage();
  try {
    c.header('Cache-Control', 'no-store');
    return c.redirect(await tryPages.look(c.env, session, c.req.param('id')), 302);
  } catch (error) {
    if (error instanceof CoreError) return problem(404, error.message);
    throw error;
  }
});

tryPageRoutes.post('/try-pages', async (c) => {
  if (c.req.header('origin') !== requestOrigin(c.req.raw)) throw new CoreError(403, 'forbidden', 'Cross-site request refused');
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooMany();
  const session = await auth.session(c.env, c.req.raw);
  if (!session) throw new CoreError(401, 'unauthenticated', 'You were signed out. Load this page again to sign in.');
  const body = await jsonBody(c);
  const id = String(body.id ?? '');
  const role = Number(body.role);
  if ((body.do === 'approve' || (body.do === 'role' && role)) && body.challenge_id === undefined) {
    await asAdmin(c.env, session);
    const { challengeId, options } = await auth.assertionOptions(c.env, SECRET_PURPOSE, session.owner);
    return c.json({ challenge_id: challengeId, options });
  }
  const assertion = { challengeId: String(body.challenge_id ?? ''), response: body.response, origin: requestOrigin(c.req.raw) };
  try {
    if (body.do === 'ask') return c.json(await tryPages.ask(c.env, session, { app: body.app, name: body.name }));
    if (body.do === 'approve') await tryPages.approve(c.env, session, id, assertion);
    else if (body.do === 'end') await tryPages.end(c.env, session, id);
    else if (body.do === 'free') await tryPages.free(c.env, session, String(body.name ?? ''));
    else if (body.do === 'role') await tryPages.setRole(c.env, session, { username: body.username, role }, assertion);
    else throw new CoreError(400, 'bad_request', 'do is ask, approve, end, free or role');
  } catch (error) {
    throw asCoreError(error) ?? error;
  }
  return c.json({ ok: true });
});
