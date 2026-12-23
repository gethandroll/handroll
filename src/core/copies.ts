import {
  CoreError,
  type AppDetail,
  type AppShortcut,
  type CopiesCore,
  type CopyLink,
  type CopyOffer,
  DEVICES,
  type InstallInput,
  type KindDef,
  type LayerPin,
  type Owner,
} from '../contract';
import { isSlug, superHost } from '../host';
import { appGrantsOf, apps, guard } from './apps';
import { originOf, sha256Hex } from './auth';
import { storedRoutines } from './routines';
import { crossing, directory, owned } from './db';
import { addDaily } from './quota';

// Copy links: one person gives another a copy of one version of an app, files only. A link is single use and pinned to
// the version that was live when it was made. What else the copy has (name, sentence, shortcuts, icon, accent, kinds, phone scope, and its
// routines without their instructions or a holder) is read from the giver's app when the link is accepted. Records
// and script grants are never given, and the free text of the kinds' schemas is left out.

const COPY_TTL_MS = 14 * 24 * 60 * 60_000;
/** Slugs tried in turn when the receiver already has the offered one, or takes it between the check and the write. */
const SLUG_TRIES = 5;

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
/** A link's code: 128 random bits. */
const newCode = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const codeHash = (code: unknown) => sha256Hex(typeof code === 'string' ? code : '');

const noLink = () => new CoreError(404, 'not_found', "This copy link can't be used any more. Ask for a new one.");
const noApp = () => new CoreError(404, 'not_found', 'No such app');

/** The giver's app, when `owner` has it and it is not in the trash. */
async function ownApp(env: Env, owner: Owner, appId: string) {
  const row = await owned(env, owner)
    .prepare('SELECT id, name, live_version FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL')
    .bind(appId, owner)
    .first<{ id: string; name: string; live_version: number | null }>();
  if (!row) throw noApp();
  return row;
}

interface Open {
  id: string;
  owner: Owner;
  app_id: string;
  version: number;
  expires: number;
  from_username: string;
  slug: string;
  name: string;
  about: string;
  shortcuts: string;
  icon: string;
  accent: string;
  grants: string;
  layers: string;
}

/** The link a code names while it can still be used, with the giver's app as it is now. Anything else is one 404. */
async function open(env: Env, code: unknown): Promise<Open> {
  const row = await crossing(env, 'copies.open')
    .prepare(
      `SELECT c.id, c.owner, c.app_id, c.version, c.expires, u.username AS from_username, a.slug, a.name, a.about, a.shortcuts, a.icon, a.accent, a.grants, a.layers
     FROM copies c
     JOIN apps a ON a.id = c.app_id AND a.deleted IS NULL
     JOIN users u ON u.id = c.owner AND u.removed IS NULL AND u.suspended IS NULL AND u.username IS NOT NULL
     WHERE c.code_hash = ? AND c.used IS NULL AND c.revoked IS NULL AND c.expires > ?`,
    )
    .bind(await codeHash(code), Date.now())
    .first<Open>();
  if (!row) throw noLink();
  return row;
}

/** Keywords whose value is one schema, or a list of schemas. */
const SCHEMA = new Set([
  'not',
  'if',
  'then',
  'else',
  'items',
  'prefixItems',
  'additionalItems',
  'contains',
  'additionalProperties',
  'propertyNames',
  'unevaluatedItems',
  'unevaluatedProperties',
  'allOf',
  'anyOf',
  'oneOf',
]);
/** Keywords whose value maps names to schemas, or for `dependencies` to a schema or a list of names. A name is never dropped. */
const NAMED = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas', 'dependencies']);
/** Keywords the validator reads whose value is data, kept as it is. */
const DATA = new Set([
  'type',
  'const',
  'enum',
  'required',
  'dependentRequired',
  'format',
  'pattern',
  'multipleOf',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minContains',
  'maxContains',
  'minProperties',
  'maxProperties',
  '$ref',
  '$id',
  '$anchor',
  '$schema',
  '$dynamicRef',
  '$dynamicAnchor',
  '$recursiveRef',
  '$recursiveAnchor',
]);

/**
 * A kind's schema with only the keywords that decide which records fit, at every depth: no titles, descriptions,
 * comments, defaults, examples or keywords of the giver's own. The giver wrote it, and an agent reads a schema in
 * `get_app` and in every refusal it gets, so text in it could pass for an instruction to the receiver's agent.
 */
function plainSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(plainSchema);
  if (!node || typeof node !== 'object') return node;
  const kept = Object.entries(node).flatMap(([key, value]): [string, unknown][] => {
    if (DATA.has(key)) return [[key, value]];
    if (SCHEMA.has(key)) return [[key, plainSchema(value)]];
    if (NAMED.has(key) && value && typeof value === 'object' && !Array.isArray(value))
      return [[key, Object.fromEntries(Object.entries(value).map(([name, v]) => [name, Array.isArray(v) ? v : plainSchema(v)]))]];
    return [];
  });
  return Object.fromEntries(kept);
}

/** `slug`, or the first of `slug2`, `slug3`, ... the receiver has no app under. */
async function freeSlug(env: Env, owner: Owner, slug: string) {
  const { results } = await owned(env, owner).prepare('SELECT slug FROM apps WHERE owner = ? AND deleted IS NULL').bind(owner).all<{ slug: string }>();
  const used = new Set(results.map((r) => r.slug));
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : String(n);
    const candidate = `${slug.slice(0, 31 - suffix.length)}${suffix}`;
    if (!used.has(candidate) && isSlug(candidate)) return candidate;
  }
}

export const copyLinks: CopiesCore = {
  async offer(env, session, appId) {
    const app = await ownApp(env, session.owner, appId);
    if (app.live_version === null)
      throw new CoreError(409, 'conflict', `"${app.name}" has never been published, so there is nothing to give. Publish it first.`);
    const code = newCode();
    const link: CopyLink = { id: crypto.randomUUID(), created: Date.now(), expires: Date.now() + COPY_TTL_MS };
    const db = crossing(env, 'copies.offer');
    const made = db
      .prepare('INSERT INTO copies (id, code_hash, owner, app_id, version, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(link.id, await codeHash(code), session.owner, app.id, app.live_version, link.created, link.expires);
    await addDaily(db, session.owner, 'copy_links', made);
    return { code, url: `${originOf(superHost(env))}/copy/${code}`, link };
  },

  async list(env, session, appId) {
    await ownApp(env, session.owner, appId);
    const { results } = await directory(env)
      .prepare(
        'SELECT id, created, expires FROM copies WHERE app_id = ? AND owner = ? AND used IS NULL AND revoked IS NULL AND expires > ? ORDER BY created DESC, id',
      )
      .bind(appId, session.owner, Date.now())
      .all<CopyLink>();
    return results;
  },

  async cancel(env, session, appId, linkId) {
    await ownApp(env, session.owner, appId);
    const done = await directory(env)
      .prepare('UPDATE copies SET revoked = ? WHERE id = ? AND app_id = ? AND owner = ? AND used IS NULL AND revoked IS NULL AND expires > ?')
      .bind(Date.now(), linkId, appId, session.owner, Date.now())
      .run();
    if (!done.meta.changes) throw new CoreError(404, 'not_found', 'No such open copy link');
  },

  async peek(env, code): Promise<CopyOffer> {
    const link = await open(env, code);
    const grants = appGrantsOf(link.grants);
    const { results } = await owned(env, link.owner).prepare('SELECT name FROM kinds WHERE app_id = ? ORDER BY name').bind(link.app_id).all<{ name: string }>();
    return {
      name: link.name,
      about: link.about,
      icon_url: `/s/copies/${code}/icon.svg`,
      accent: link.accent,
      kinds: results.map((k) => k.name),
      devices: DEVICES.filter((device) => grants[device]),
      from_username: link.from_username,
      expires: link.expires,
    };
  },

  async used(env, session, code) {
    const app = await crossing(env, 'copies.open')
      .prepare('SELECT a.slug, a.name, a.deleted FROM copies c JOIN apps a ON a.id = c.used_by_app AND a.owner = ? WHERE c.code_hash = ?')
      .bind(session.owner, await codeHash(code))
      .first<{ slug: string; name: string; deleted: number | null }>();
    if (app?.deleted)
      throw new CoreError(
        404,
        'not_found',
        `You removed ${app.name}, the app you added from this link. "Your data" in Settings shows the day it is deleted. To have it again, ask for a new link.`,
      );
    return app?.slug ?? null;
  },

  async icon(env, code) {
    return (await open(env, code)).icon;
  },

  async accept(env, session, code): Promise<AppDetail> {
    for (let attempt = 0; ; attempt++) {
      const link = await open(env, code);
      const { results } = await owned(env, link.owner)
        .prepare('SELECT name, schema, search_fields, file_fields FROM kinds WHERE app_id = ? ORDER BY name')
        .bind(link.app_id)
        .all<{ name: string; schema: string; search_fields: string; file_fields: string }>();
      const kinds = results.map((k) => ({
        name: k.name,
        schema: plainSchema(JSON.parse(k.schema)) as KindDef['schema'],
        search_fields: JSON.parse(k.search_fields),
        file_fields: JSON.parse(k.file_fields),
      }));
      const input: InstallInput = {
        id: crypto.randomUUID(),
        slug: await freeSlug(env, session.owner, link.slug),
        name: link.name,
        about: link.about,
        shortcuts: JSON.parse(link.shortcuts) as AppShortcut[],
        icon: link.icon,
        accent: link.accent,
        kinds,
        grants: appGrantsOf(link.grants),
        layers: JSON.parse(link.layers) as LayerPin[],
        // What an agent keeps doing for the app, and not how: instructions an agent wrote for one person stay theirs.
        routines: (await storedRoutines(env, link.owner, link.app_id)).map((r) => ({ ...r, instructions: '' })),
        files: { from: { app_id: link.app_id, version: link.version } },
      };
      // The link is spent in the app's own batch: the app and the spend are both written or neither is, and of two
      // accepts racing on one link the second's guard rolls its batch back.
      const now = Date.now();
      const across = crossing(env, 'copies.accept');
      const spend = [
        across.prepare('UPDATE apps SET copied_from = ? WHERE id = ? AND owner = ?').bind(link.owner, input.id, session.owner),
        across
          .prepare(
            `UPDATE copies SET used = ?, used_by_app = ? WHERE id = ? AND used IS NULL AND revoked IS NULL AND expires > ?
             AND EXISTS (SELECT 1 FROM users WHERE id = copies.owner AND suspended IS NULL)`,
          )
          .bind(now, input.id, link.id, now),
        guard(across, 'changes() = 1'),
      ];
      try {
        return await apps.install(env, session, input, { on: across, statements: spend });
      } catch (error) {
        if (!(error instanceof CoreError) || error.code !== 'conflict') throw error;
        // Someone took the slug since it was read: the next free one is tried. Any other conflict is a lost race for the link.
        if (error.detail.field === 'slug' && attempt + 1 < SLUG_TRIES) continue;
        if (error.detail.field !== 'slug') await open(env, code);
        throw error;
      }
    }
  },
};
