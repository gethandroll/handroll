// An example added to an account, as it is: by its owner in Explore, or by someone who asked for it in a demo
// (src/super/demo.ts). Nothing a visitor typed in the demo is part of it.
import { CoreError, LIMITS, type Actor, type AppDetail } from '../contract';
import type { Demo, Example } from '../examples';
import { apps } from './apps';
import { owned } from './db';
import { demoAt } from './try-pages';

/** `<name>.<id>`: the demo asked for, and the id its app will have, so that it is added once. */
export const ASKED_COOKIE = '__Host-demo';
export const ASKED_OPTIONS = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const;

/** What the text of the cookie, or of the connect page's form, asks for, or null. */
export async function askedFor(env: Env, text: unknown): Promise<{ demo: Demo; id: string; text: string } | null> {
  const m = typeof text === 'string' && /^([a-z0-9]+)\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(text);
  const demo = m && (await demoAt(env, m[1]));
  return demo ? { demo, id: m[2], text: m[0] } : null;
}

type Session = Extract<Actor, { type: 'session' }>;

/**
 * Adds the example as it is, published, under its own slug, or the first free "<slug>2", "<slug>3", ... when the owner
 * already has one. An owner cannot hold more apps than the quota, so one more try than that always finds a free slug or
 * the quota. An admin has no quota, and past that many copies is told the slug is taken. `id` is the app's, a new one when
 * left out.
 */
export async function addExample(env: Env, session: Session, example: Example, id?: string): Promise<AppDetail> {
  const files = { write: example.files };
  for (let n = 1; ; n++) {
    const slug = n === 1 ? example.app.slug : `${example.app.slug}${n}`;
    try {
      return await apps.install(env, session, { ...example.app, id, slug, files });
    } catch (error) {
      if (!(error instanceof CoreError && error.code === 'conflict' && error.detail.field === 'slug') || n > LIMITS.user_apps) throw error;
    }
  }
}

/** Adds the example as the app `id`, once: false, with nothing made, when the owner has had that app already. */
export async function addOnce(env: Env, session: Session, example: Example, id: string): Promise<boolean> {
  const has = () => owned(env, session.owner).prepare('SELECT 1 FROM apps WHERE id = ? AND owner = ?').bind(id, session.owner).first();
  if (await has()) return false;
  try {
    await addExample(env, session, example, id);
    return true;
  } catch (error) {
    if (await has()) return false; // the same call a moment earlier made it
    throw error;
  }
}
