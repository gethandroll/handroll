import {
  CoreError,
  LIMITS,
  type Actor,
  type AppDetail,
  type RoutineChanges,
  type RoutineDef,
  type RoutineView,
  type Owner,
  type RoutinesCore,
} from '../contract';
import { owned, type Handle } from './db';
import { apps, commit, event, guard, loadApp, type Author } from './apps';
import { checkCron, cronWords } from './cron';

// Routines: work an agent keeps doing for an app, declared by the agent and listed for the owner. Every statement on
// the `routines` table lives here, but for those that belong to another batch: an agent connecting again takes over
// what its earlier connection held (src/core/auth.ts), a revoked agent lets go (src/mcp/grants.ts), a routine nobody
// holds, or whose agent has stopped coming for it, makes its app need attention (src/core/attention.ts), and the
// agent's visits and the sweep that finds a routine behind are in src/core/behind.ts.
//
// A routine is known by its name within its app. A set of routines is always given whole, and compared with what is
// stored name by name: a new name is a new routine, so a rename is a removal and an addition.

type Row = {
  id: string;
  name: string;
  does: string;
  cadence: string | null;
  reads: string;
  writes: string;
  needs: string;
  instructions: string;
  agent_id: string | null;
};
type ViewRow = Row & { agent_name: string | null };

const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bytes = (text: string) => new TextEncoder().encode(text).length;
const list = (items: string[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(items);

const NAME_CHARS = 40;
const DOES_CHARS = 240;
const NEEDS = 5;
const NEED_CHARS = 60;

/** The fields of a definition the owner reads, in the order `RoutineChanges` lists them; `instructions` last. */
const FIELDS = ['does', 'cadence', 'reads', 'writes', 'needs', 'instructions'] as const;

function checkKinds(value: unknown, kinds: string[], field: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((k) => typeof k !== 'string')) throw invalid(field, `${field} is a list of the app's kinds`);
  const unknown = value.find((k) => !kinds.includes(k));
  if (unknown !== undefined) throw invalid(field, `${field} names "${unknown}", which is not a kind of this app. Its kinds are ${list(kinds) || 'none'}.`);
  return [...new Set(value as string[])].sort();
}

function checkCadence(value: unknown, field: string): RoutineDef['cadence'] {
  if (value === undefined || value === null) return null;
  if (!isObject(value) || Object.keys(value).some((k) => k !== 'cron' && k !== 'tz') || typeof value.cron !== 'string' || typeof value.tz !== 'string')
    throw invalid(
      field,
      'cadence is {"cron": five fields, "tz": an IANA time zone}, like {"cron": "0 7 * * *", "tz": "Europe/London"} for 7:00 every day, or null for work done when the owner asks',
    );
  const why = checkCron(value.cron, value.tz);
  if (why) throw invalid(field, why);
  return { cron: value.cron, tz: value.tz };
}

/**
 * A set of routines in one form, checked against the app's kinds. `instructed(name)` says whether a routine of that
 * name must come with instructions: one an agent declares does, while a routine that is already stored, or one a copy
 * brings without them, may have none until the agent that takes it on writes them.
 */
export function checkRoutines(input: unknown, kinds: string[], instructed: (name: string) => boolean): RoutineDef[] {
  if (input === undefined) return [];
  if (!Array.isArray(input)) throw invalid('routines', 'routines is a list of {name, does, cadence, reads, writes, needs, instructions}');
  if (input.length > LIMITS.routines_per_app)
    throw invalid('routines', `routines lists ${input.length}; an app may have at most ${LIMITS.routines_per_app}. Give fewer, or fold two into one.`);
  const seen = new Set<string>();
  return input.map((routine: unknown, i): RoutineDef => {
    const at = (key: string) => `routines[${i}].${key}`;
    if (!isObject(routine)) throw invalid(`routines[${i}]`, 'A routine is {name, does, cadence, reads, writes, needs, instructions}');
    const { name, does, needs = [], instructions = '' } = routine;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > NAME_CHARS)
      throw invalid(at('name'), `A routine's name is 1 to ${NAME_CHARS} characters, the label the owner reads, like "Morning receipts"`);
    const label = name.trim();
    if (seen.has(label)) throw invalid(at('name'), `Two routines are named "${label}". A name is unique in the app: give each its own.`);
    seen.add(label);
    if (typeof does !== 'string' || !does.trim() || does.trim().length > DOES_CHARS)
      throw invalid(at('does'), `does is one sentence of 1 to ${DOES_CHARS} characters: what the routine does, as the owner reads it`);
    if (typeof instructions !== 'string') throw invalid(at('instructions'), 'instructions is text');
    if (!instructions.trim() && instructed(label))
      throw invalid(at('instructions'), `"${label}" has no instructions. Write what the agent that does it follows, so another agent can take it on.`);
    if (bytes(instructions) > LIMITS.routine_instructions_bytes)
      throw invalid(at('instructions'), `The instructions of "${label}" are ${bytes(instructions)} bytes; at most ${LIMITS.routine_instructions_bytes}.`);
    if (!Array.isArray(needs) || needs.some((n) => typeof n !== 'string'))
      throw invalid(at('needs'), 'needs is a list of what the routine needs from outside the app, in words, like ["Gmail"]');
    if (needs.length > NEEDS) throw invalid(at('needs'), `needs lists ${needs.length}; a routine names at most ${NEEDS}.`);
    if ((needs as string[]).some((n) => !n.trim() || n.trim().length > NEED_CHARS))
      throw invalid(at('needs'), `Each of needs is 1 to ${NEED_CHARS} characters, like "Gmail"`);
    return {
      name: label,
      does: does.trim(),
      cadence: checkCadence(routine.cadence, at('cadence')),
      reads: checkKinds(routine.reads, kinds, at('reads')),
      writes: checkKinds(routine.writes, kinds, at('writes')),
      needs: (needs as string[]).map((n) => n.trim()),
      instructions,
    };
  });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What replacing `before` with `after` does, routine by routine, by name. */
export function diff(before: RoutineDef[], after: RoutineDef[]): RoutineChanges {
  const was = new Map(before.map((r) => [r.name, r]));
  const names = new Set(after.map((r) => r.name));
  const changes: RoutineChanges = { added: [], changed: [], removed: before.filter((r) => !names.has(r.name)).map((r) => r.name) };
  for (const to of after) {
    const from = was.get(to.name);
    if (!from) changes.added.push(to);
    else {
      const fields = FIELDS.filter((f) => !same(from[f], to[f]));
      if (fields.length) changes.changed.push({ name: to.name, fields, to });
    }
  }
  return changes;
}

/**
 * Does the change need the owner? An addition does, and so does a change to anything the owner reads. Rewording
 * instructions and removing do not: only the agent that holds a routine may reword it (`planRoutineChange`).
 */
export const waits = (changes: RoutineChanges) => changes.added.length > 0 || changes.changed.some((c) => c.fields.some((f) => f !== 'instructions'));

/** Each cadence in the words the owner reads, by routine name. */
export const routineWords = (defs: RoutineDef[], now = Date.now()): Record<string, string> =>
  Object.fromEntries(defs.flatMap((r) => (r.cadence ? [[r.name, cronWords(r.cadence.cron, r.cadence.tz, now)]] : [])));

const defOf = (r: Row): RoutineDef => ({
  name: r.name,
  does: r.does,
  cadence: r.cadence === null ? null : JSON.parse(r.cadence),
  reads: JSON.parse(r.reads),
  writes: JSON.parse(r.writes),
  needs: JSON.parse(r.needs),
  instructions: r.instructions,
});

/**
 * The app's routines and who holds each, as one value, read in SQL the same way when planned and when written, so a
 * guard can compare them: a claim in between changes who may reword what.
 */
const PRINT =
  '(SELECT json_group_array(json_array(name, does, cadence, reads, writes, needs, instructions, agent_id)) FROM (SELECT * FROM routines WHERE app_id = ?1 ORDER BY name))';

/** The app's routines as they are stored, by name. */
export async function storedRoutines(env: Env, owner: Owner, appId: string): Promise<RoutineDef[]> {
  return (await owned(env, owner).prepare('SELECT * FROM routines WHERE app_id = ? ORDER BY name').bind(appId).all<Row>()).results.map(defOf);
}

/** Each routine whole, with its cadence in words and the agent that holds it. */
export async function routineViews(env: Env, owner: Owner, appId: string): Promise<RoutineView[]> {
  const { results } = await owned(env, owner)
    .prepare(
      'SELECT r.*, g.name AS agent_name FROM routines r LEFT JOIN agents g ON g.id = r.agent_id AND g.owner = r.owner WHERE r.app_id = ? ORDER BY r.name',
    )
    .bind(appId)
    .all<ViewRow>();
  const now = Date.now();
  return results.map((r) => {
    const def = defOf(r);
    return {
      ...def,
      ...(def.cadence && { cadence_words: cronWords(def.cadence.cron, def.cadence.tz, now) }),
      agent: r.agent_id === null ? null : { id: r.agent_id, name: r.agent_name ?? 'An agent' },
    };
  });
}

/**
 * Writes one routine. `holder` is the agent that declared it: it holds the routine only if its connection is still
 * live when this runs, which for a change the owner approved is when they approve it. Null leaves it with nobody.
 */
export const insertRoutine = (env: Env, appId: string, owner: Owner, def: RoutineDef, holder: string | null) =>
  owned(env, owner)
    .prepare(
      `INSERT INTO routines (id, app_id, owner, name, does, cadence, reads, writes, needs, instructions, agent_id, created)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, (SELECT id FROM agents WHERE id = ?11 AND owner = ?3 AND revoked IS NULL), ?12)`,
    )
    .bind(
      crypto.randomUUID(),
      appId,
      owner,
      def.name,
      def.does,
      def.cadence && JSON.stringify(def.cadence),
      JSON.stringify(def.reads),
      JSON.stringify(def.writes),
      JSON.stringify(def.needs),
      def.instructions,
      holder,
      Date.now(),
    );

/** Every routine of an app goes with it. */
export const removeRoutines = (env: Env, appId: string, owner: Owner) =>
  owned(env, owner).prepare('DELETE FROM routines WHERE app_id = ? AND owner = ?').bind(appId, owner);

/**
 * The statements that replace an app's routines with `next`, guarded against the routines as they were read: a
 * change committed in between makes this one a 409, so a rewording planned before a removal never brings the
 * routine back, and nothing the owner did not see is written. A routine kept or changed keeps its holder; a new one
 * is held by `actor` when it is an agent.
 */
export async function planRoutineChange(env: Env, actor: Author, app: { id: string; owner: string; name: string }, input: unknown, kinds: string[]) {
  const db = owned(env, app.owner);
  const [print, rows] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT ${PRINT} AS print`).bind(app.id),
    db
      .prepare(
        'SELECT r.*, g.name AS agent_name FROM routines r LEFT JOIN agents g ON g.id = r.agent_id AND g.owner = r.owner WHERE r.app_id = ? ORDER BY r.name',
      )
      .bind(app.id),
  ]);
  const stored = rows!.results as ViewRow[];
  const before = stored.map(defOf);
  const names = new Set(before.map((r) => r.name));
  const next = checkRoutines(input, kinds, (name) => actor.type === 'agent' && !names.has(name));
  const changes = diff(before, next);
  const nothing = !changes.added.length && !changes.changed.length && !changes.removed.length;
  // The agent that holds a routine follows its instructions, so only that agent may reword them. The owner may.
  const reworded = changes.changed.filter((c) => c.fields.includes('instructions'));
  if (actor.type === 'agent')
    for (const { name } of reworded) {
      const row = stored.find((r) => r.name === name)!;
      if (row.agent_id !== actor.id) throw notYours(row, app);
    }
  // The text before and after each rewording goes on record, so the owner can read what their agent was told.
  const was = new Map(before.map((r) => [r.name, r.instructions]));
  const told = {
    before: Object.fromEntries(reworded.map((c) => [c.name, was.get(c.name)!])),
    after: Object.fromEntries(reworded.map((c) => [c.name, c.to.instructions])),
  };
  return {
    next,
    adds: waits(changes),
    statements: [
      guard(db, `${PRINT} IS ?2`, app.id, print!.results[0]!.print),
      ...(nothing
        ? []
        : [
            db
              .prepare('DELETE FROM routines WHERE app_id = ? AND owner = ? AND name IN (SELECT value FROM json_each(?))')
              .bind(app.id, app.owner, JSON.stringify(changes.removed)),
            ...changes.changed.map(({ to }) =>
              db
                // A new cadence restarts the count of the routine's silence (src/core/behind.ts); any other change does not.
                .prepare(
                  'UPDATE routines SET does = ?1, cadence = ?2, reads = ?3, writes = ?4, needs = ?5, instructions = ?6, since = CASE WHEN cadence IS ?2 THEN since ELSE ?10 END WHERE app_id = ?7 AND owner = ?8 AND name = ?9',
                )
                .bind(
                  to.does,
                  to.cadence && JSON.stringify(to.cadence),
                  JSON.stringify(to.reads),
                  JSON.stringify(to.writes),
                  JSON.stringify(to.needs),
                  to.instructions,
                  app.id,
                  app.owner,
                  to.name,
                  Date.now(),
                ),
            ),
            ...changes.added.map((def) => insertRoutine(env, app.id, app.owner, def, actor.type === 'agent' ? actor.id : null)),
            ...event(env, actor, app.id, 'routine.change', {
              ...(reworded.length && { before: { instructions: told.before } }),
              after: {
                added: changes.added.map((r) => r.name),
                changed: changes.changed.map((c) => c.name),
                removed: changes.removed,
                ...(reworded.length && { instructions: told.after }),
              },
            }),
          ]),
    ],
  };
}

/** The 409 for an agent rewording a routine it does not hold: nobody's must be claimed first, another's is left to that agent. */
const notYours = (row: ViewRow, app: { name: string }) =>
  new CoreError(
    409,
    'conflict',
    row.agent_id === null
      ? `No agent does "${row.name}" for ${app.name} yet, so its instructions cannot be changed. Call claim_routine {app, routine: "${row.name}"} first, then change them.`
      : `${row.agent_name ?? 'Another agent'} does "${row.name}" for ${app.name}, so only it can change the instructions. Send "${row.name}" as get_app shows it, and ask the user to tell ${row.agent_name ?? 'that agent'} what should change.`,
    { field: 'routines' },
  );

async function one(db: Handle<'owned'>, appId: string, name: string) {
  return db
    .prepare('SELECT r.*, g.name AS agent_name FROM routines r LEFT JOIN agents g ON g.id = r.agent_id AND g.owner = r.owner WHERE r.app_id = ? AND r.name = ?')
    .bind(appId, name)
    .first<ViewRow>();
}

const noRoutine = (app: { name: string }, name: string) =>
  new CoreError(404, 'not_found', `${app.name} has no routine "${name}". get_app lists its routines by name.`);

/** The 409 for a routine another agent holds: taking it over from that agent is not possible. */
const heldByOther = (row: ViewRow, app: { name: string }) =>
  new CoreError(
    409,
    'conflict',
    `${row.agent_name ?? 'Another agent'} already does "${row.name}" for ${app.name}, so it cannot be taken on. Only a routine no agent does can be.`,
  );

export const routines: RoutinesCore = {
  async claim(env, actor: Actor, ref, name): Promise<AppDetail> {
    const app = await loadApp(env, actor, ref);
    if (actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'Only a connected agent can take on a routine: it is then the one that does it');
    const db = owned(env, actor.owner);
    const row = await one(db, app.id, name);
    if (!row) throw noRoutine(app, name);
    // A claim is the agent coming for the routine, so it counts as a visit, new or not (src/core/behind.ts).
    if (row.agent_id === actor.id) {
      await db.prepare('UPDATE routines SET seen = ? WHERE id = ? AND agent_id = ?').bind(Date.now(), row.id, actor.id).run();
      return apps.get(env, actor, app.id);
    }
    if (row.agent_id !== null) throw heldByOther(row, app);
    try {
      await commit(db, [
        db
          .prepare(
            'UPDATE routines SET agent_id = ?1, seen = ?4 WHERE id = ?2 AND agent_id IS NULL AND EXISTS (SELECT 1 FROM agents WHERE id = ?1 AND owner = ?3 AND revoked IS NULL)',
          )
          .bind(actor.id, row.id, actor.owner, Date.now()),
        guard(db, 'changes() = 1'),
        ...event(env, actor, app.id, 'routine.claim', { after: { routine: row.name } }),
      ]);
    } catch (error) {
      // Another agent took it, or the routine went, between the read and the write: say which.
      const now = await one(db, app.id, name);
      if (!now) throw noRoutine(app, name);
      if (now.agent_id !== null && now.agent_id !== actor.id) throw heldByOther(now, app);
      throw error;
    }
    return apps.get(env, actor, app.id);
  },

  async remove(env, actor, ref, name) {
    const app = await loadApp(env, actor, ref);
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can stop expecting a routine');
    const db = owned(env, actor.owner);
    if (!(await one(db, app.id, name))) throw noRoutine(app, name);
    await commit(db, [
      db.prepare('DELETE FROM routines WHERE app_id = ? AND owner = ? AND name = ?').bind(app.id, actor.owner, name),
      guard(db, 'changes() = 1'),
      ...event(env, actor, app.id, 'routine.change', { after: { added: [], changed: [], removed: [name] } }),
    ]);
    return apps.get(env, actor, app.id);
  },

  async release(env, actor, ref, name) {
    const app = await loadApp(env, actor, ref);
    if (actor.type !== 'session') throw new CoreError(403, 'forbidden', 'Only the owner can take a routine from its agent');
    const db = owned(env, actor.owner);
    const row = await one(db, app.id, name);
    if (!row) throw noRoutine(app, name);
    if (row.agent_id === null) return apps.get(env, actor, app.id);
    // Its `seen` was the other agent's visit, so it goes too: whoever claims it next is counted from then.
    await commit(db, [
      db.prepare('UPDATE routines SET agent_id = NULL, seen = NULL WHERE id = ? AND agent_id = ?').bind(row.id, row.agent_id),
      guard(db, 'changes() = 1'),
      ...event(env, actor, app.id, 'routine.release', { after: { routine: row.name, agent: row.agent_name ?? 'An agent' } }),
    ]);
    return apps.get(env, actor, app.id);
  },

  async heldBy(env, owner) {
    const { results } = await owned(env, owner)
      .prepare(
        `SELECT r.agent_id, r.app_id, a.name AS app, r.name AS routine FROM routines r JOIN apps a ON a.id = r.app_id AND a.deleted IS NULL
       WHERE r.owner = ? AND r.agent_id IS NOT NULL ORDER BY a.name, a.id, r.name`,
      )
      .bind(owner)
      .all<{ agent_id: string; app_id: string; app: string; routine: string }>();
    const held = new Map<string, { app_id: string; app: string; routine: string }[]>();
    for (const { agent_id, ...r } of results) held.set(agent_id, [...(held.get(agent_id) ?? []), r]);
    return held;
  },
};
