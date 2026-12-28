import { Hono } from 'hono';
import { html, raw } from 'hono/html';
import { jsonBody } from '../body';
import { CoreError, SECRET_PURPOSE, type Reach } from '../contract';
import { auth, requestOrigin } from '../core/auth';
import { asCoreError } from '../core/errors';
import { overLimit, tooMany } from '../core/ratelimit';
import { widens } from '../core/reach';
import { REACH_STYLE, reachFields } from '../reach-form';
import { answerCoreError } from './errors';
import { problem, respond } from './grant';
import { reachPage } from './queries';

// /reach/<agent id>: where the owner chooses which apps one agent may reach, from its card in Settings. Written by the
// Worker, as /grant is, so the super app's script holds no more than the link to it. Letting the agent into more takes a
// touch of a passkey, which the answer to Save asks for; taking apps away does not.
export const reachRoutes = new Hono<{ Bindings: Env }>();

reachRoutes.onError(answerCoreError);

const STYLE = `${REACH_STYLE}
  main { text-align: left; }
  main a { color: inherit; }
`;

// `seen` is what the page was drawn from. Save sends it back, so a page left open changes nothing.
const SAVE = `
  const form = document.getElementById('form');
  const button = document.getElementById('save');
  const out = document.getElementById('out');
  const say = (text, name = 'Refused') => Object.assign(new Error(text), { name });
  const send = async (more) => {
    const all = form.elements.reach.value === 'all';
    const chosen = all ? null : [...form.querySelectorAll('[name=app]:checked')].map((box) => box.value);
    const answer = await fetch(location.pathname, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seen: JSON.parse(form.dataset.seen), chosen, ...more }),
    }).catch(() => { throw say('Could not reach Handroll. Check your connection and try again.'); });
    const reply = await answer.json().catch(() => null);
    if (!answer.ok) throw say((reply && reply.error && reply.error.message) || 'Something went wrong. Try again.');
    return reply;
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    out.textContent = '';
    button.disabled = true;
    let asked = 0;
    try {
      let reply = await send({});
      if (reply.options) {
        asked = Date.now();
        const response = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: reply.options });
        reply = await send({ challenge_id: reply.challenge_id, response });
      }
      location.replace(reply.location);
    } catch (error) {
      const name = error && error.name;
      out.textContent = name === 'Refused' ? error.message
        : name === 'NotAllowedError' && Date.now() - asked < 1000 ? 'No passkey prompt opened. If this page is inside another app, open it in Safari or Chrome and try again.'
        : name === 'NotAllowedError' ? 'That was cancelled, so nothing was changed.'
        : 'Your passkey could not be used here, so nothing was changed. Try again.';
      button.disabled = false;
      button.focus();
    }
  });
`;

reachRoutes.get('/reach/:id', async (c) => {
  const session = await auth.session(c.env, c.req.raw);
  // Settings shows the sign-in, and then the agent's card with the way back here.
  if (!session) return c.redirect('/settings', 302);
  const page = await reachPage(c.env, session.owner, c.req.param('id'));
  if (!page) return problem(404, 'No such agent. It may have been disconnected.');
  const nonce = crypto.randomUUID();
  const main = html`<style nonce="${nonce}">
      ${raw(STYLE)}
    </style>
    <h1>What ${page.name} can reach</h1>
    <p>It can read and change the apps you let it reach, and make new ones.</p>
    <form id="form" data-seen="${JSON.stringify(page.reach)}">
      ${reachFields(page.apps, page.reach)}
      <p class="note">Letting it into more asks for your passkey.</p>
      <p id="out" role="alert"></p>
      <p><button id="save">Save</button></p>
    </form>
    <p><a href="/settings">Back to Settings</a></p>
    <script nonce="${nonce}" src="/oauth/webauthn.js"></script>
    <script nonce="${nonce}">
      ${raw(SAVE)}
    </script>`;
  return respond(nonce, `What ${page.name} can reach`, main, 200);
});

/** A reach as the page sends it: null for every app, or a list of app ids. */
function reachIn(value: unknown, field: string): Reach {
  if (value === null) return null;
  if (Array.isArray(value) && value.every((id) => typeof id === 'string')) return value;
  throw new CoreError(422, 'invalid', `${field} is null or a list of app ids`, { field });
}

reachRoutes.post('/reach/:id', async (c) => {
  if (c.req.header('origin') !== requestOrigin(c.req.raw)) throw new CoreError(403, 'forbidden', 'Cross-site request refused');
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooMany();
  const session = await auth.session(c.env, c.req.raw);
  if (!session) throw new CoreError(401, 'unauthenticated', 'You were signed out. Load this page again to sign in.');
  const body = await jsonBody(c);
  const reach = { seen: reachIn(body.seen, 'seen'), chosen: reachIn(body.chosen, 'chosen') };
  if (widens(reach.seen, reach.chosen) && body.challenge_id === undefined) {
    const { challengeId, options } = await auth.assertionOptions(c.env, SECRET_PURPOSE, session.owner);
    return c.json({ challenge_id: challengeId, options });
  }
  try {
    await auth.setReach(c.env, session, c.req.param('id'), reach, {
      challengeId: String(body.challenge_id ?? ''),
      response: body.response,
      origin: requestOrigin(c.req.raw),
    });
  } catch (error) {
    throw asCoreError(error) ?? error;
  }
  return c.json({ location: '/settings' });
});

reachRoutes.all('/reach/*', (c) =>
  c.req.method === 'GET' ? problem(404, 'No such page.') : c.json({ error: { code: 'not_found', message: 'No such page' } }, 404),
);
