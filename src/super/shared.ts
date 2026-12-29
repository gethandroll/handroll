import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { html } from 'hono/html';
import { jsonBody } from '../body';
import { CoreError, GRANT_CODE_TTL_MS, JOINED_COOKIE, joinedMark } from '../contract';
import { auth, requestOrigin } from '../core/auth';
import { asCoreError } from '../core/errors';
import { overLimit, tooMany } from '../core/ratelimit';
import { linkCodeHash, sharing } from '../core/sharing';
import { inviteOnly } from '../core/signup';
import { iconHeaders } from '../icon';
import { signIn } from './auth';
import { answerCoreError } from './errors';
import { passkeyStep, problem, respond } from './grant';
import { linkCard, linkIcon } from './link-card';

// /shared/<code>: where a share link opens, signed in or not, for a person to join someone's app. Written by the Worker,
// as /grant is, and no part of the super app's script. Joining always takes a passkey, so nobody joins by opening a
// page. Every dead link is one answer, whatever made it dead: a page for a GET, the same words as JSON for the rest.
export const sharedRoutes = new Hono<{ Bindings: Env }>();

sharedRoutes.onError(answerCoreError);

const DEAD = 'This link does not work. Ask for a new one.';
const dead = () => problem(404, DEAD);

/** The challenge's purpose: the link's own, by the hash of its code, so a challenge made for one link accepts no other. */
const purpose = async (code: string) => `share:${await linkCodeHash(code)}`;

const sameOrigin = (req: Request) => {
  if (req.headers.get('origin') !== requestOrigin(req)) throw new CoreError(403, 'forbidden', 'Cross-site request refused');
};

const list = (items: string[]) => new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(items);

/** `run`, with a dead link as the answer for a GET: the page. */
const orDead = async (run: () => Promise<Response>) => {
  try {
    return await run();
  } catch (error) {
    if (asCoreError(error)?.status === 404) return dead();
    throw error;
  }
};

sharedRoutes.get('/shared/:code', (c) =>
  orDead(async () => {
    const code = c.req.param('code');
    const offer = await sharing.peek(c.env, code);
    const signedIn = !!(await auth.session(c.env, c.req.raw));
    const { owner_name: owner, app_name: app } = offer;
    const nonce = crypto.randomUUID();
    const main = html`<style nonce="${nonce}">.join img { background: ${offer.accent}; }</style>
<div class="join">
<img src="/shared/${code}/icon.svg" alt="" width="64" height="64">
<h1>${owner} wants to use ${app} with you</h1>
<p>You will both see and change the same things in it.</p>
<p><strong>What you put in it belongs to ${owner}.</strong> ${owner} can change this app, read everything in it, and send it elsewhere. Join only if you trust ${owner}.</p>
${offer.devices.length ? html`<p class="note">It can ask for: your ${list(offer.devices)}. Your phone asks you first.</p>` : ''}
${offer.hosts.length ? html`<p class="note">Its code can reach: ${list(offer.hosts)}.</p>` : ''}
<p class="note">${owner} never sees your other apps, and your agents never see this one.</p>
${
  offer.full
    ? html`<p><strong>${app} has all the people it can have, so you cannot join it now.</strong> Ask ${owner} to tell you when there is room, then open this link again.</p>`
    : passkeyStep(nonce, 'Join with your passkey', `/shared/${code}/options`, `/shared/${code}/accept`, {})
}
${
  signedIn || offer.full
    ? ''
    : offer.new_accounts === 'yes'
      ? html`<p><a class="alt" href="/join/${code}">New here? Create your account</a></p>`
      : offer.new_accounts === 'full'
        ? html`<p>All the spots are taken for now. <a href="/join">Join the waitlist</a> for the next ones.</p>`
        : (await inviteOnly(c.env))
          ? html`<p class="note">This link works only with a Handroll account you already have.</p>`
          : html`<p><a class="alt" href="/join">New here? Create your account</a></p>
<p class="note">Then open this link again.</p>`
}
</div>`;
    const title = `Join ${app}`;
    const description = offer.about || `${owner} wants to use ${app} with you.`;
    return respond(nonce, title, main, 200, linkCard({ title, description, image: `${requestOrigin(c.req.raw)}/shared/${code}/icon.png` }));
  }),
);

sharedRoutes.get('/shared/:code/icon.svg', (c) =>
  orDead(async () => new Response((await sharing.icon(c.env, c.req.param('code'))).icon, { headers: iconHeaders('no-store') })),
);

sharedRoutes.get('/shared/:code/icon.png', (c) => orDead(async () => linkIcon(c.executionCtx, await sharing.icon(c.env, c.req.param('code')))));

sharedRoutes.post('/shared/:code/options', async (c) => {
  sameOrigin(c.req.raw);
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooMany();
  const code = c.req.param('code');
  await sharing.peek(c.env, code);
  // No one is named: the browser offers every passkey it holds here, and one the link cannot use is refused at accept.
  const { challengeId, options } = await auth.assertionOptions(c.env, await purpose(code));
  return c.json({ challenge_id: challengeId, options });
});

sharedRoutes.post('/shared/:code/accept', async (c) => {
  sameOrigin(c.req.raw);
  if (await overLimit(c.env, c.req.raw, 'auth')) return tooMany();
  const code = c.req.param('code');
  await sharing.peek(c.env, code);
  const body = await jsonBody(c);
  const proof = await auth.verifyAssertion(c.env, String(body.challenge_id), await purpose(code), body.response, requestOrigin(c.req.raw));
  const { url } = await sharing.accept(c.env, { owner: proof.owner }, code);
  // The app asks /grant who is here. The passkey just answered that, so nobody gives it twice or arrives as another
  // account. The app may be open here as someone else, so they may ask for one fresh grant in this browser (src/super/grant.ts).
  await signIn(c, proof.owner, proof.passkeyId);
  setCookie(c, JOINED_COOKIE, joinedMark(url, proof.owner), { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: GRANT_CODE_TTL_MS / 1000 });
  return c.json({ location: `${url}/auth/grant` });
});

sharedRoutes.all('/shared/*', (c) => (c.req.method === 'GET' ? dead() : c.json({ error: { code: 'not_found', message: DEAD } }, 404)));
