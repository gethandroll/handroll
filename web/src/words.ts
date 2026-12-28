// Plain-language wording. The default screens never say schema, kind, scope, token, grant or OAuth.
import {
  LIMITS,
  type PlanKey,
  type AppDetail,
  type AttentionReason,
  type EgressLogView,
  type FeedEvent,
  type FileChange,
  type HostGrant,
  type Instead,
  type KindDef,
  type Pay,
  type RecordGrants,
  type VersionDiff,
} from '../../src/contract';
import { called } from '../../src/headline';

const FIELD: Record<string, string> = { url: 'link', id: 'ID' };
const text = (s: string) => s.replace(/_/g, ' ');

const properties = (kind: KindDef) => Object.entries((kind.schema.properties as Record<string, { type?: unknown } | undefined> | undefined) ?? {});

/** What a kind keeps, field by field. A file field says it is a file: the owner's yes to the kind is the yes to its files. */
export const fields = (kind: KindDef) =>
  properties(kind).map(([k, def]) => {
    const name = FIELD[k] ?? text(k);
    return kind.file_fields?.includes(k) ? `${name} ${def?.type === 'array' ? '(files)' : '(a file)'}` : name;
  });

/**
 * Whether a kind has a field that looks like the address of a picture, which the app would load from another site.
 * A file field is not one: its pictures come from the app's own address.
 */
export const loadsPictures = (kinds: KindDef[]) =>
  kinds.some((k) => properties(k).some(([f]) => !k.file_fields?.includes(f) && /image|photo|picture|thumbnail/i.test(f)));
export const PICTURES = 'This app may load pictures from other websites, which lets those sites see your IP address.';

export function plural(kind: string) {
  const k = text(kind);
  return /[^aeiou]y$/.test(k) ? `${k.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(k) ? `${k}es` : `${k}s`;
}
export const singular = text;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "a, b and c", in the words of Handroll and not of the browser's language. */
export const list = (items: string[]) => new Intl.ListFormat('en-GB').format(items);

/** "You can read and change bookmarks and read recipes", or "You have no access". Of an app with no kinds that would read as if its owner cannot open it. */
export function youCan(kinds: unknown[] | undefined, scope: RecordGrants, future = false) {
  if (kinds?.length === 0) return 'It saves nothing in Handroll.';
  const names = (level: string) =>
    Object.keys(scope)
      .filter((k) => scope[k] === level)
      .map(plural);
  const write = names('write');
  const read = names('read');
  const can = [write.length && `read and change ${list(write)}`, read.length && `read ${list(read)}`].filter(Boolean).join(' and ');
  return can ? `You ${future ? 'will be able to' : 'can'} ${can}.` : `You ${future ? 'will have' : 'have'} no access.`;
}

/** A record's name: its title, else its name, else its first piece of text. */
export function recordTitle(data: Record<string, unknown> | null | undefined) {
  const d = data ?? {};
  const pick = d.title ?? d.name ?? Object.values(d).find((v) => typeof v === 'string' && v);
  return typeof pick === 'string' ? pick : 'an item';
}

// A time and its AM or PM stay on one line: some browsers put an ordinary space between them.
const whole = (time: string) => time.replace(/\s(?=[AP]M\b)/, '\u00a0');
export const when = (ms: number) => whole(new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
/** With its year, for a date that may be more than one away, unless `short`. */
export const dated = (ms: number, short?: boolean) =>
  new Date(ms).toLocaleDateString(undefined, { year: short ? undefined : 'numeric', month: 'long', day: 'numeric' });
export const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
export const clock = (ms: number) => whole(new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }));

/** "Recipes’ script", "Journal’s script": how the screens name the code an app runs on its own. */
export const scriptOf = (appName: string) => `${appName}${appName.endsWith('s') ? '’' : '’s'} script`;

/** Each reason an app needs its owner, in a few words: for the accessible name of its tile. */
export const ATTENTION_SHORT: Record<AttentionReason['reason'], string> = {
  safety_update: 'it needs a safety update',
  script_stopped: 'its script stopped',
  script_needs_key: 'a key is missing',
  connection_lapsed: 'a connection needs reconnecting',
  script_not_set_up: 'its script is not set up',
  routine_unheld: 'a routine has no agent',
  routine_behind: 'a routine may have stopped',
  notify_reaches_no_device: 'reminders reach none of your devices',
  locked: 'it is locked by your plan',
  asleep: 'it is asleep',
  pages_failing: 'something in it keeps going wrong',
};

/**
 * One reason as the app's page tells it: the sentence (`lead`, then `rest`) and what settles it. `link` goes to
 * Settings, with the way back. `ask` is a button that puts `text` in the ask box; with no agent connected the page says
 * to connect one so it gets `done`. `stopped` is when a stopped script was paused and its last error.
 */
export function attentionWords(
  r: AttentionReason,
  app: { name: string; slug: string },
  stopped?: { paused: number; error: string },
): { lead: string; rest: string; link?: { text: string; to: string }; ask?: { label: string; text: string; done: string } } {
  const script = scriptOf(app.name);
  const settings = (query: string) => `/settings/services?${query}&returnTo=${encodeURIComponent(`/apps/${app.slug}`)}`;
  switch (r.reason) {
    case 'safety_update':
      return {
        lead: `${app.name} needs a safety update.`,
        rest: `${r.problems.map(({ risk, until }) => `${risk} ${until}`).join(' ')} The update does not touch what you saved.`,
        ask: {
          label: 'Ask to update this',
          text: `${app.name} needs a safety update. Make it, check it in the preview, then publish.`,
          done: 'updated',
        },
      };
    case 'script_stopped':
      return {
        lead: `${script} stopped.`,
        rest: `It kept failing, so it was paused on ${when(stopped!.paused)}. It will not run again until you resume it.`,
        ask: { label: 'Ask to fix this', text: `Fix ${script} — the last run failed with: ${stopped!.error}`, done: 'fixed' },
      };
    case 'script_needs_key':
      return {
        lead: `${script} needs ${called(r.secret)} for ${r.host}.`,
        rest: 'It will not run until you add it.',
        link: { text: 'Add it in Settings', to: settings(`addKey=${encodeURIComponent(r.secret)}&host=${encodeURIComponent(r.host)}`) },
      };
    case 'connection_lapsed':
      return {
        lead: `${r.secret} needs reconnecting.`,
        rest: `${r.host} has stopped accepting it, so ${script} will not run until you reconnect it.`,
        link: { text: 'Reconnect it in Settings', to: settings(`reconnect=${encodeURIComponent(r.secret)}`) },
      };
    case 'script_not_set_up':
      return {
        lead: `${script} is not set up.`,
        rest: 'It has not been given what it may do, so nothing runs yet.',
        ask: { label: 'Ask to finish setting it up', text: `Finish setting up ${script}: ask for what it may do.`, done: 'set up' },
      };
    case 'routine_unheld':
      return {
        lead: `${r.routine} has no agent.`,
        rest: 'No agent will do it until you give it to one.',
      };
    case 'routine_behind':
      return {
        lead: `${r.routine} may have stopped.`,
        rest: `${r.agent} does it, and has not opened ${app.name} for it ${r.seen === null ? 'in over a day' : `since ${when(r.seen)}`}.`,
      };
    case 'notify_reaches_no_device':
      return {
        lead: `Reminders from ${app.name} reach none of your devices.`,
        rest: `Open ${app.name} on your phone and turn them on.`,
      };
    case 'locked':
      return {
        lead: `${app.name} is locked.`,
        rest: 'Your plan holds fewer apps than you have, and this is not one you opened most recently. Nothing in it is deleted. Remove another app to open it again.',
      };
    case 'asleep':
      return {
        lead: `${app.name} is asleep.`,
        rest: `Nobody opened it for ${LIMITS.idle_days} days, so ${script} is not running. Open the app to wake it.`,
      };
    case 'pages_failing':
      return {
        lead: `Something in ${app.name} keeps going wrong.`,
        rest: '',
        ask: { label: 'Ask to fix this', text: `Fix what keeps going wrong in ${app.name}: read its errors in get_app first.`, done: 'fixed' },
      };
  }
}

/** "1 file", "3 files". */
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** The first line of an error: the rest is where in the code it happened. */
export const firstLine = (error: string | null | undefined) => (error ?? '').split('\n')[0].trim() || 'no reason given';

/** "3 changes, 1 notification", or nothing when it did neither. */
export const tally = (changes = 0, notifications = 0) =>
  [changes && count(changes, 'change'), notifications && count(notifications, 'notification')].filter(Boolean).join(', ');

type Ran = { ok?: boolean; error?: string | null; changes?: number; notifications?: number };
/** "ran at 7:00 AM: 3 changes, 1 notification", or that it failed and why. */
function ran(e: FeedEvent) {
  const r = (e.after ?? {}) as Ran;
  const what = tally(r.changes, r.notifications);
  const at = `${r.ok === false ? 'failed' : 'ran'} at ${clock(e.created)}`;
  return r.ok === false ? `${at}${what ? `, after ${what}` : ''}: ${firstLine(r.error)}` : `${at}: ${what || 'nothing changed'}`;
}

/**
 * One entry of the feed: an event, and for a script's run everything else that run did, newest first. For an agent's
 * call that changed several items, `event` is the newest of its changes and `parts` is all of them.
 */
export interface Line {
  event: FeedEvent;
  parts: FeedEvent[] | null;
}

/** Events as the feed lists them: one line per run of a script, or per call of an agent, with what it did under it. */
export function lines(events: FeedEvent[]): Line[] {
  const out: Line[] = [];
  const runs = new Map<string, Line>();
  for (const e of events) {
    const run = e.run_id ? runs.get(e.run_id) : undefined;
    if (!run) {
      const line = { event: e, parts: e.run_id ? (e.call ? [e] : []) : null };
      if (e.run_id) runs.set(e.run_id, line);
      out.push(line);
    } else if (e.action === 'script.run') {
      run.parts!.unshift(run.event);
      run.event = e;
    } else run.parts!.push(e);
  }
  return out;
}

/** One line of the feed. `by` replaces who did it, for a line listed under its script's run. */
export const sentence = (e: FeedEvent, by = e.who) => `${by} ${e.did ?? ran(e)}`;

/** A line of the feed itself: an agent's call that changed several items is said once, for all of them. */
export const headline = ({ event }: Line) => (event.call ? `${event.who} added or changed ${count(event.call.changes, 'item')} at once` : sentence(event));

/** The lines under a change of routines: what was added, what changed and what was removed, by name. */
export function routineLines(e: FeedEvent) {
  if (e.action !== 'routine.change') return [];
  const { added, changed, removed } = e.after as { added: string[]; changed: string[]; removed: string[] };
  const parts: [string, string[]][] = [
    ['Added', added],
    ['Changed', changed],
    ['Removed', removed],
  ];
  return parts.flatMap(([did, names]) => (names.length ? [`${did} ${list(names)}`] : []));
}

/** Each routine whose instructions a change of routines reworded: the line that says so, and the text as it was and as it is. */
export function rewordings(e: FeedEvent) {
  if (e.action !== 'routine.change') return [];
  const was = (e.before as { instructions?: Record<string, string> } | null)?.instructions ?? {};
  const now = (e.after as { instructions?: Record<string, string> }).instructions ?? {};
  return Object.keys(now).map((name) => ({ line: `Changed the instructions of ${name}`, was: was[name] ?? '', now: now[name]! }));
}

/** One request an app's script made to another service: what it did, and where. Never the query, which is not kept. */
export function requestLine(r: Pick<EgressLogView, 'method' | 'host' | 'path'>) {
  const did = r.method === 'GET' ? 'Read from' : r.method === 'DELETE' ? 'Asked to delete at' : 'Sent to';
  return `${did} ${r.host}${r.path === '/' ? '' : r.path}`;
}

/** Whether Handroll let the request through, and if the service then turned it down. */
export function requestOutcome(r: Pick<EgressLogView, 'allowed' | 'status'>) {
  if (!r.allowed) return 'Refused';
  if (r.status === null) return 'Allowed, but the service did not answer';
  return r.status < 400 ? 'Allowed' : `Allowed, but the service said no (${r.status})`;
}

/** The services a script would use a saved key for, where no key of that name is saved for that address. */
export const missingKeys = (hosts: HostGrant[] = [], keys: { name: string; host: string }[]) =>
  hosts.filter((h) => h.secret !== undefined && !keys.some((k) => k.name === h.secret && k.host === h.host));

/** The services a script would use a connection for, where the service has stopped accepting that connection. */
export const lapsedConnections = (hosts: HostGrant[] = [], keys: { name: string; host: string; connection?: { connected: boolean } }[]) =>
  hosts.filter((h) => keys.some((k) => k.name === h.secret && k.host === h.host && k.connection?.connected === false));

/** The names, among what the owner set up, that are connections: how `grantSentences` knows to say "connection". */
export const connectionNames = (keys: { name: string; connection?: unknown }[] = []) => keys.filter((k) => k.connection).map((k) => k.name);

/** An address as people paste it, made into the bare name a key is saved for: "https://API.example.com/v1" is "api.example.com". */
export const bareAddress = (typed: string) =>
  typed
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '');

export const FEEDBACK_TYPE: Record<string, string> = { blocker: 'Blocked', pitfall: 'Pitfall', dead_end: 'Dead end', idea: 'Idea' };

// ---- what a new version changes ---------------------------------------------
// The screens say "what changed" and "a copy"; a version's reference is only ever shown under details.

/** "340 bytes", "12 kB", "1.1 MB". */
export const fileSize = (bytes: number) =>
  bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : bytes >= 1000 ? `${Math.round(bytes / 1000)} kB` : count(bytes, 'byte');

/** "3 files change, 1 is added and 2 are removed." The first part names files; the rest lean on it. */
export function changeSummary(diff: Pick<VersionDiff, 'from' | 'files'>) {
  const n = (change: FileChange['change']) => diff.files.filter((f) => f.change === change).length;
  if (!diff.from) return `This is the first version to go live. It has ${count(n('added'), 'file')}.`;
  const parts = (
    [
      ['changed', 'changes', 'change'],
      ['added', 'is added', 'are added'],
      ['removed', 'is removed', 'are removed'],
    ] as const
  ).flatMap(([change, one, many]) => (n(change) ? [{ n: n(change), verb: n(change) === 1 ? one : many }] : []));
  if (!parts.length) return 'None of its files change.';
  return `${list(parts.map((p, i) => (i === 0 ? `${count(p.n, 'file')} ${p.verb}` : `${p.n} ${p.verb}`)))}.`;
}

/** The file an app's own code lives in: it runs with nobody watching, so a change to it is said out loud. */
export const SCRIPT_FILE = 'script.js';
export function scriptChange(files: Pick<FileChange, 'path' | 'change'>[], appName: string) {
  const change = files.find((f) => f.path === SCRIPT_FILE)?.change;
  if (!change) return null;
  const what =
    change === 'added'
      ? `This adds code that ${appName} runs on its own`
      : change === 'removed'
        ? `This removes the code that ${appName} runs on its own`
        : `This changes the code that ${appName} runs on its own`;
  return change === 'removed' ? `${what}.` : `${what}. It can still do only what you have allowed.`;
}

/** One file of the list: "Added, 12 kB", "Removed", "Changed, 1.1 MB (it was 900 kB)". */
export function fileChange(f: Pick<FileChange, 'change' | 'before' | 'after'>) {
  if (f.change === 'removed' || !f.after) return 'Removed';
  if (f.change === 'added' || !f.before) return `Added, ${fileSize(f.after.size)}`;
  return `Changed, ${fileSize(f.after.size)}${f.before.size === f.after.size ? '' : ` (it was ${fileSize(f.before.size)})`}`;
}

/** The files a new version brings whose lines the page does not show, those that can run first. A removed file leaves nothing to run or read. */
export const unshown = <F extends Pick<FileChange, 'patch' | 'after' | 'runs'>>(files: F[]) =>
  files.filter((f) => f.patch === null && f.after).sort((a, b) => +b.runs - +a.runs);

export interface PatchLine {
  type: 'add' | 'del' | 'same' | 'at';
  text: string;
}
/**
 * A unified patch as lines to show: added, removed and unchanged ones, and "Around line 12" where a new stretch
 * begins. The file header and the "no newline" marker are left out. Always shown as text, never as markup.
 */
export function patchLines(patch: string): PatchLine[] {
  const out: PatchLine[] = [];
  let body = false;
  for (const line of patch.split('\n')) {
    const at = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (at) {
      body = true;
      out.push({ type: 'at', text: `Around line ${Math.max(1, Number(at[1]))}` });
    } else if (body && line[0] === '+') out.push({ type: 'add', text: line.slice(1) });
    else if (body && line[0] === '-') out.push({ type: 'del', text: line.slice(1) });
    else if (body && line[0] === ' ') out.push({ type: 'same', text: line.slice(1) });
  }
  return out;
}

/** The first seven characters of a version's reference, as it is shown under details. */
export const shortRef = (commit: string) => commit.slice(0, 7);

/** An address for a copy, from its name: "Recipes copy" is "recipescopy". Lowercase letters and digits, starting with a letter, at most 31. */
export const slugFrom = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/^[0-9]+/, '')
    .slice(0, 31);

/**
 * The line under "Inside <app>" on the app's page, from what the app already answers: what is saved, how its script is
 * doing, and how many routines agents keep. A part that does not apply is left out.
 */
export function insideHint(app: Pick<AppDetail, 'kinds' | 'script' | 'routines'>) {
  const saved = app.kinds.reduce((n, k) => n + k.record_count, 0);
  const parts = [saved ? `${saved} saved` : 'Nothing saved yet'];
  const script = app.script;
  if (script) {
    // The agent's practice runs changed nothing, so they do not say how the script is doing.
    const last = script.last_runs.find((r) => !r.dry_run);
    parts.push(
      script.paused !== null
        ? script.paused_reason === 'failures'
          ? 'script stopped'
          : 'script paused'
        : !last
          ? 'script has not run yet'
          : last.ok
            ? 'script worked'
            : 'script failed',
    );
  }
  if (app.routines.length) parts.push(count(app.routines.length, 'routine'));
  return parts.join(' · ');
}

/** The one-time week-one card on Apps: its lead, then each question by the field it is posted as, its words and its choices, each shown by its words and posted by its fixed label. */
export const WEEK_ONE_LEAD = 'One question about your first week.';
export const WEEK_ONE: [keyof WeekOneAnswer, string, [string, string][]][] = [
  [
    'instead',
    'What would you have used instead?',
    [
      ['Claude Artifacts', 'artifacts'],
      ['A website builder (Sites)', 'sites'],
      ['An app from the store', 'store_app'],
      ['Nothing', 'nothing'],
      ['Something else', 'other'],
    ] satisfies [string, Instead][],
  ],
  [
    'pay',
    'Would you pay $4.99 a month to keep Handroll?',
    [
      ['Yes', 'yes'],
      ['Maybe', 'maybe'],
      ['No', 'no'],
    ] satisfies [string, Pay][],
  ],
];
/** The card's answer once both questions are answered. */
export type WeekOneAnswer = { instead: Instead; pay: Pay };

/** The plans' names as people read them (PLANS in src/contract.ts holds what each allows). What one costs comes with the account's plan, since it is a setting. */
export const PLAN_WORDS: Record<PlanKey, string> = { free: 'Free', hobby: 'Hobby', pro: 'Pro' };

/** How many people an app may have beside its owner, as Settings and the people screen say it to the owner. */
export const peopleBeside = (most: number) => (most === 1 ? '1 person besides you' : `up to ${most} people besides you`);
