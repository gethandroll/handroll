// What an owner sends from inside an app in Review mode: words like an ask box's, kept as a request, and beside them
// what they did before, the errors the page met and a picture of the screen. All SQL for them is here.
import { askUrl, LINKED_AGENTS, reportPrompt } from '../agents';
import { CoreError, LIMITS, type PlayInput, type PlayStep, type ReportEvidence, type ReportInput, type ReportStep, type ReportsCore } from '../contract';
import { keptFromAgents } from './access';
import { crossing, owned } from './db';
import { jsonBytes } from './history';
import { newcomerGuard, newcomerRefused } from './newcomers';
import { reaches } from './reach';
import { REQUEST_MAX, requestView, UUID, type RequestRow } from './requests';

const DAY_MS = 86_400_000;
/** Reports whose evidence one cron tick deletes; the next tick takes the rest. */
const SWEEP_BATCH = 200;

// Bounds of what a page sends that the contract leaves to the server. Wide enough for any real screen and session.
const NAME_MAX = 60;
const ROLE_MAX = 30;
const PATH_MAX = 200;
const AT_MAX = PATH_MAX + 20; // `<path>:<line>:<column>`
const SCREEN_MAX = 10_000;
const POINT_MAX = 2 * SCREEN_MAX; // a drag may leave the screen; replayOf brings its points back into the window
const AGO_MAX = DAY_MS;
const DRAG_MS_MAX = 60_000;
const DRAG_POINTS = [2, 20] as const;
const ERRORS_MAX = 10;
const VERSION_MAX = 1_000_000;
const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Space', 'Tab'] as const;
/** The longest base64 of a picture of `LIMITS.report_picture_bytes`: checked before anything is decoded. */
const PICTURE_CHARS = Math.ceil(LIMITS.report_picture_bytes / 3) * 4;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

// The player's window and what it counts for a tap (src/core/play.ts): a replay must pass `player.check`.
const WINDOW = [390, 844] as const;
const TAP_MS = 100;

const notFound = () => new CoreError(404, 'not_found', 'No such report');
const noApp = () => new CoreError(404, 'not_found', 'No such app');
const forbidden = (message: string) => new CoreError(403, 'forbidden', message);
// A refusal names the field and what it takes, never what was sent: a page's own code may have put anything there.
const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });

type Fields = Record<string, unknown>;

/** An object with exactly these keys. */
function fields(value: unknown, field: string, keys: readonly string[]): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(field, `${field} is an object with ${keys.join(', ')}`);
  const o = value as Fields;
  if (Object.keys(o).some((k) => !keys.includes(k))) throw invalid(field, `${field} takes only ${keys.join(', ')}: leave out any other key`);
  const missing = keys.find((k) => !Object.hasOwn(o, k));
  if (missing !== undefined) throw invalid(`${field}.${missing}`, `${field}.${missing} is missing`);
  return o;
}

function whole(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw invalid(field, `${field} is a whole number from ${min} to ${max}`);
  return value;
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || value.length > max) throw invalid(field, `${field} is text of at most ${max} characters`);
  return value;
}

function list(value: unknown, field: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw invalid(field, `${field} is a list of ${min} to ${max} items`);
  return value;
}

function point(value: unknown, field: string): [number, number] {
  const [x, y] = list(value, field, 2, 2);
  return [whole(x, `${field}.0`, -POINT_MAX, POINT_MAX), whole(y, `${field}.1`, -POINT_MAX, POINT_MAX)];
}

/** A path of the app as a play opens it: no query, no fragment, nothing that leaves the app's root or its host. */
function path(value: unknown, field: string): string {
  const p = text(value, field, PATH_MAX);
  let decoded = p;
  try {
    decoded = decodeURIComponent(p);
  } catch {
    // an escape that does not decode is checked as written
  }
  if (!/^\/(?!\/)[^?#\\\s]*$/.test(p) || decoded.includes('..'))
    throw invalid(field, `${field} is the page's path: it starts with one / and has no ?, # or ..`);
  return p;
}

function step(value: unknown, field: string): ReportStep {
  const did = typeof value === 'object' && value !== null ? (value as Fields).did : undefined;
  switch (did) {
    case 'tap': {
      const s = fields(value, field, ['ago', 'did', 'role', 'name', 'at']);
      return {
        ago: whole(s.ago, `${field}.ago`, 0, AGO_MAX),
        did,
        role: text(s.role, `${field}.role`, ROLE_MAX),
        name: text(s.name, `${field}.name`, NAME_MAX),
        at: s.at === null ? null : point(s.at, `${field}.at`),
      };
    }
    case 'drag': {
      const s = fields(value, field, ['ago', 'did', 'points', 'ms']);
      return {
        ago: whole(s.ago, `${field}.ago`, 0, AGO_MAX),
        did,
        points: list(s.points, `${field}.points`, ...DRAG_POINTS).map((p, i) => point(p, `${field}.points.${i}`)),
        ms: whole(s.ms, `${field}.ms`, 0, DRAG_MS_MAX),
      };
    }
    case 'key': {
      const s = fields(value, field, ['ago', 'did', 'key']);
      if (!(KEYS as readonly unknown[]).includes(s.key)) throw invalid(`${field}.key`, `${field}.key is one of ${KEYS.join(', ')}`);
      return { ago: whole(s.ago, `${field}.ago`, 0, AGO_MAX), did, key: s.key as (typeof KEYS)[number] };
    }
    case 'type': {
      const s = fields(value, field, ['ago', 'did', 'name']);
      return { ago: whole(s.ago, `${field}.ago`, 0, AGO_MAX), did, name: text(s.name, `${field}.name`, NAME_MAX) };
    }
    default:
      throw invalid(`${field}.did`, `${field}.did is tap, drag, key or type`);
  }
}

function evidenceOf(value: unknown): ReportEvidence {
  const e = fields(value, 'evidence', ['path', 'version', 'screen', 'steps', 'errors']);
  const [width, height] = list(e.screen, 'evidence.screen', 2, 2);
  return {
    path: path(e.path, 'evidence.path'),
    version: e.version === null ? null : whole(e.version, 'evidence.version', 1, VERSION_MAX),
    screen: [whole(width, 'evidence.screen.0', 1, SCREEN_MAX), whole(height, 'evidence.screen.1', 1, SCREEN_MAX)],
    steps: list(e.steps, 'evidence.steps', 0, LIMITS.report_steps).map((s, i) => step(s, `evidence.steps.${i}`)),
    errors: list(e.errors, 'evidence.errors', 0, ERRORS_MAX).map((raw, i) => {
      const at = `evidence.errors.${i}`;
      const error = fields(raw, at, ['message', 'at']);
      return { message: text(error.message, `${at}.message`, LIMITS.app_error_chars), at: text(error.at, `${at}.at`, AT_MAX) };
    }),
  };
}

/** The picture's bytes: a JPEG, its length checked before it is decoded. */
function pictureOf(value: unknown): Uint8Array | null {
  if (value === null) return null;
  const notJpeg = () => invalid('picture', 'picture is a JPEG in base64, or null');
  const tooLarge = () => invalid('picture', `picture is at most ${LIMITS.report_picture_bytes} bytes: send it smaller, or null`);
  if (typeof value !== 'string') throw notJpeg();
  if (value.length > PICTURE_CHARS) throw tooLarge();
  if (!BASE64.test(value)) throw notJpeg();
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  if (bytes.length > LIMITS.report_picture_bytes) throw tooLarge();
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw notJpeg();
  return bytes;
}

function inputOf(value: unknown): Omit<ReportInput, 'picture'> & { picture: Uint8Array | null } {
  const r = fields(value, 'report', ['id', 'text', 'evidence', 'picture']);
  if (typeof r.id !== 'string' || !UUID.test(r.id)) throw invalid('id', 'id is a UUID in lower case');
  if (typeof r.text !== 'string') throw invalid('text', 'text is the words, a string, which may be empty');
  const words = r.text.trim();
  if (words.length > REQUEST_MAX) throw invalid('text', `Keep it under ${REQUEST_MAX} characters`);
  return { id: r.id, text: words, evidence: evidenceOf(r.evidence), picture: pictureOf(r.picture) };
}

const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max);

/**
 * The steps of a report as a play takes them, on the player's window: points are scaled from the report's screen, a
 * tap with a name is a tap by name, one with neither name nor point is left out, and a typed step types `test`, since
 * a report never holds what was typed. The pauses between steps are kept where they fit: the longest ones while there
 * are steps to spare, each then shortened until the play is within `LIMITS.play_ms`. Drags that together are longer
 * than that are shortened too. Null when there is nothing to play.
 */
export function replayOf(evidence: ReportEvidence): PlayInput | null {
  const [width, height] = evidence.screen;
  const scale = ([x, y]: [number, number]): [number, number] => [
    clamp(Math.round((x * WINDOW[0]) / width), WINDOW[0]),
    clamp(Math.round((y * WINDOW[1]) / height), WINDOW[1]),
  ];
  const acts: { step: PlayStep; ago: number; ms: number }[] = [];
  for (const s of evidence.steps) {
    if (s.did === 'tap') {
      if (s.name) acts.push({ step: { tap: s.name }, ago: s.ago, ms: TAP_MS });
      else if (s.at) acts.push({ step: { tap: scale(s.at) }, ago: s.ago, ms: TAP_MS });
    } else if (s.did === 'drag') acts.push({ step: { drag: s.points.map(scale), ms: s.ms }, ago: s.ago, ms: s.ms });
    else if (s.did === 'key') acts.push({ step: { key: s.key }, ago: s.ago, ms: 0 });
    else acts.push({ step: { type: 'test' }, ago: s.ago, ms: 0 });
  }
  if (!acts.length) return null;

  // The pause before each step: from the end of the one played before it to its start.
  const pauses = acts.map((a, i) => (i === 0 ? 0 : Math.max(0, acts[i - 1]!.ago - a.ago - acts[i - 1]!.ms)));

  const tapMs = acts.reduce((sum, a) => sum + ('tap' in a.step ? a.ms : 0), 0);
  const dragMs = acts.reduce((sum, a) => sum + ('drag' in a.step ? a.ms : 0), 0);
  if (tapMs + dragMs > LIMITS.play_ms) {
    const share = (LIMITS.play_ms - tapMs) / dragMs;
    for (const a of acts) if ('drag' in a.step) a.step.ms = a.ms = Math.floor(a.ms * share);
  }
  const budget = LIMITS.play_ms - acts.reduce((sum, a) => sum + a.ms, 0);

  // The longest pauses, as many as there are steps to spare; then the longest of them cut to one length so they fit.
  const kept = pauses
    .map((ms, i) => ({ ms, i }))
    .filter((p) => p.ms > 0)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, LIMITS.play_steps - acts.length)
    .sort((a, b) => a.ms - b.ms);
  let left = budget;
  let cap = Infinity;
  for (const [n, p] of kept.entries()) {
    const even = left / (kept.length - n);
    if (p.ms > even) {
      cap = Math.floor(even);
      break;
    }
    left -= p.ms;
  }
  const wait = new Map(kept.map((p) => [p.i, Math.min(p.ms, cap)]));

  const steps: PlayStep[] = [];
  for (const [i, a] of acts.entries()) {
    const ms = wait.get(i) ?? 0;
    if (ms > 0) steps.push({ wait: ms });
    steps.push(a.step);
  }
  return { page: evidence.path, steps };
}

type ReadRow = RequestRow & { evidence: string | null; picture: ArrayBuffer | number[] | null; agent_records: number | null };

export const reports: ReportsCore = {
  async add(env, actor, appId, raw) {
    if (actor.type === 'preview') throw forbidden('A preview sends no report: open the installed app to send one');
    if (actor.type !== 'app') throw forbidden("A report is sent from inside the owner's installed app");
    if (actor.appId !== appId) throw noApp();
    if (actor.member) throw forbidden('Only the owner of this app sends it reports');
    const input = inputOf(raw);
    const { owner } = actor;
    const db = owned(env, owner);
    const now = Date.now();
    const day = now - (now % DAY_MS);
    const evidence = JSON.stringify(input.evidence);
    // One transaction. The request is saved only while the app is in Review mode and its day has room, both read in
    // the statement so that two at once cannot both pass; the evidence only when that statement saved a row; then the
    // app keeps the evidence of its newest reports. What happened is read after, in the same batch.
    const [saved, , , found, linked] = await db
      .batch([
        db
          .prepare(
            `INSERT INTO requests (id, owner, app_id, text, source, created)
           SELECT ?1, ?2, ?3, ?4, 'app', ?5
            WHERE EXISTS (SELECT 1 FROM apps WHERE id = ?3 AND owner = ?2 AND deleted IS NULL AND review_mode = 1)
              AND (SELECT COUNT(*) FROM requests WHERE app_id = ?3 AND owner = ?2 AND source = 'app' AND created >= ?6) < ?7
           ON CONFLICT (id) DO NOTHING`,
          )
          .bind(input.id, owner, appId, input.text, now, day, LIMITS.reports_per_day),
        db
          .prepare('INSERT INTO report_evidence (request_id, owner, app_id, evidence, picture, created) SELECT ?, ?, ?, ?, ?, ? WHERE changes() = 1')
          .bind(input.id, owner, appId, evidence, input.picture, now),
        db
          .prepare(
            `DELETE FROM report_evidence WHERE app_id = ?1 AND owner = ?2 AND request_id NOT IN
             (SELECT request_id FROM report_evidence WHERE app_id = ?1 AND owner = ?2 ORDER BY created DESC, rowid DESC LIMIT ?3)`,
          )
          .bind(appId, owner, LIMITS.reports_kept),
        db
          .prepare(
            `SELECT a.name, a.review_mode,
                  (SELECT r.owner = ?2 AND r.app_id IS ?1 AND r.source = 'app' FROM requests r WHERE r.id = ?3) AS mine
             FROM apps a WHERE a.id = ?1 AND a.owner = ?2 AND a.deleted IS NULL`,
          )
          .bind(appId, owner, input.id),
        db.prepare('SELECT DISTINCT opens FROM agents WHERE owner = ? AND revoked IS NULL AND opens IS NOT NULL').bind(owner),
        newcomerGuard(env, owner, 500 + jsonBytes(input.text) + jsonBytes(evidence) + (input.picture?.byteLength ?? 0), now),
      ])
      .catch((error: unknown) => {
        throw newcomerRefused(error, now) ?? error;
      });
    const app = found!.results[0] as { name: string; review_mode: number; mine: number | null } | undefined;
    if (!app) throw noApp();
    if (!saved!.meta.changes && app.mine !== 1) {
      if (app.mine === 0) throw new CoreError(409, 'conflict', 'That report id is already in use: make a new one');
      if (app.review_mode !== 1)
        throw new CoreError(409, 'review_off', 'Review mode is off for this app, so nothing was sent. Turn it on from the app’s page in Handroll.');
      throw new CoreError(
        429,
        'rate_limited',
        `This app has taken ${LIMITS.reports_per_day} reports today, the most it takes in a UTC day. Send it tomorrow.`,
        {
          retry_after: Math.ceil((day + DAY_MS - now) / 1000),
        },
      );
    }
    const opens = new Set((linked!.results as { opens: string }[]).map((r) => r.opens));
    const prompt = reportPrompt(input.id, app);
    return {
      id: input.id,
      prompt,
      agents: LINKED_AGENTS.filter((a) => opens.has(a.id)).map((a) => ({ name: a.name, url: askUrl(a.open, prompt, prompt) })),
    };
  },

  async read(env, actor, id) {
    if (actor.type !== 'session' && actor.type !== 'agent') throw forbidden('Only the owner and their agents read what was sent');
    const row = await owned(env, actor.owner)
      .prepare(
        `SELECT r.id, r.text, r.source, r.created, r.app_id, a.slug AS app_slug, a.name AS app_name, a.agent_records, e.evidence, e.picture
           FROM requests r LEFT JOIN apps a ON a.id = r.app_id
           LEFT JOIN report_evidence e ON e.request_id = r.id AND e.owner = r.owner
          WHERE r.id = ? AND r.owner = ?`,
      )
      .bind(id, actor.owner)
      .first<ReadRow>();
    if (!row || (row.app_id !== null && !reaches(actor, row.app_id))) throw notFound();
    // With the app's agent switch off an agent gets the owner's words alone: what the page met, and a picture of it, show
    // what members wrote.
    if (keptFromAgents(actor, row.agent_records !== 0)) return { request: requestView(row), evidence: null, replay: null, picture: null };
    const evidence = row.evidence === null ? null : (JSON.parse(row.evidence) as ReportEvidence);
    return {
      request: requestView(row),
      evidence,
      replay: evidence && replayOf(evidence),
      picture: row.picture === null ? null : new Uint8Array(row.picture),
    };
  },

  async list(env, session, appId) {
    if (session.type !== 'session') throw forbidden('Only the owner lists the reports of an app');
    const db = owned(env, session.owner);
    const [app, found] = await db.batch([
      db.prepare('SELECT 1 FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL').bind(appId, session.owner),
      db
        .prepare(
          `SELECT r.id, r.text, r.created,
                  COALESCE(json_array_length(e.evidence, '$.steps'), 0) AS steps,
                  COALESCE(json_array_length(e.evidence, '$.errors'), 0) AS errors,
                  e.picture IS NOT NULL AS picture
             FROM requests r LEFT JOIN report_evidence e ON e.request_id = r.id AND e.owner = r.owner
            WHERE r.app_id = ? AND r.owner = ? AND r.source = 'app' ORDER BY r.created DESC, r.rowid DESC`,
        )
        .bind(appId, session.owner),
    ]);
    if (!app!.results.length) throw noApp();
    return (found!.results as { id: string; text: string; created: number; steps: number; errors: number; picture: number }[]).map((r) => ({
      ...r,
      picture: r.picture === 1,
    }));
  },

  async remove(env, session, id) {
    if (session.type !== 'session') throw forbidden('Only the owner removes a report');
    const db = owned(env, session.owner);
    const [, removed] = await db.batch([
      db.prepare('DELETE FROM report_evidence WHERE request_id = ? AND owner = ?').bind(id, session.owner),
      db.prepare("DELETE FROM requests WHERE id = ? AND owner = ? AND source = 'app'").bind(id, session.owner),
    ]);
    if (!removed!.meta.changes) throw notFound();
  },

  async sweep(env, now) {
    // Every owner's old evidence: a crossing, as the cron is no one's.
    const done = await crossing(env, 'reports.sweep')
      .prepare('DELETE FROM report_evidence WHERE request_id IN (SELECT request_id FROM report_evidence WHERE created < ? LIMIT ?)')
      .bind(now - LIMITS.report_days * DAY_MS, SWEEP_BATCH)
      .run();
    return done.meta.changes;
  },
};
