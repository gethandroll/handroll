// What an approval asks, and what grants let an app do, in the owner's words. Pure TypeScript, shared by the super app's
// screens and by the push notification that tells the owner one is waiting, so the two never word it differently.
import { kindsGranted, type ApprovalPayload, type ApprovalView, type Gates, type HostGrant, type LeftAccess, type ScriptGrants } from './contract';

/**
 * What each approval rule holds back, as Settings lists the switches and the agent consent page lists what an
 * agent will ask first. A change of name, description, icon or colour follows `create_app`, so its label says so.
 */
export const GATE_LABELS: [keyof Gates, string][] = [
  ['create_app', 'Creating a new app, or changing an app’s name, description, icon or colour'],
  ['change_kinds', 'Changing what an app keeps'],
  ['change_grants', 'Letting you do more in an app'],
  ['sensitive_grants', 'Letting an app ask for your camera, microphone or location, or do more on its own'],
  ['publish', 'Making a new version of an app live'],
];

/** What a request would let a script do: a change of script grants, or a new app that comes with them. */
export const scriptGrantsOf = (p: ApprovalPayload) =>
  p.type === 'change_script_grants' ? p.grants : p.type === 'create_app' ? p.app.script_grants : undefined;

/** Whether a request was taken back by the agent that made it (`approvals.withdraw`), not decided by the owner. */
export const isWithdrawn = (a: Pick<ApprovalView, 'result'>) => (a.result as { code?: string } | null)?.code === 'withdrawn';

/** `appName` is the app the change is for; a request to create an app names it itself. */
export function approvalHeadline(agentName: string, payload: ApprovalPayload, appName = 'an app') {
  switch (payload.type) {
    case 'create_app':
      return payload.from
        ? `${agentName} wants to make a copy of ${payload.from.name}${payload.app.name === payload.from.name ? '' : ` called ${payload.app.name}`}`
        : `${agentName} wants to create an app called ${payload.app.name}`;
    case 'change_kinds':
      return `${agentName} wants to change what ${appName} keeps`;
    case 'change_grants':
      return `${agentName} wants to change what ${appName} allows`;
    case 'change_identity': {
      // Shortcuts are not a way the app looks or is described, so they are said apart.
      const lone = payload.name === undefined && payload.about === undefined && payload.icon === undefined && payload.accent === undefined;
      if (lone && payload.shortcuts !== undefined) return `${agentName} wants to change the shortcuts of ${appName}`;
      const how = [
        (payload.icon !== undefined || payload.accent !== undefined || (payload.name === undefined && payload.about === undefined)) && 'looks',
        payload.about !== undefined && 'is described',
      ].filter(Boolean);
      return payload.name === undefined
        ? `${agentName} wants to change how ${appName} ${how.join(' and ')}`
        : `${agentName} wants to rename ${appName} to ${payload.name}${how.length ? ` and change how it ${how.join(' and ')}` : ''}`;
    }
    case 'change_script_grants':
      return `${agentName} wants to change what ${appName} may do on its own`;
    case 'publish':
      return `${agentName} wants to make version ${payload.version} of ${appName} live`;
    case 'change_routines':
      return `${agentName} wants to change what it keeps doing for ${appName}`;
    case 'change_brief':
      return `${agentName} wants to change what ${appName} is for`;
  }
}

/** A kind name as people say it: `meal_plan` is "meal plans". A name that already ends in one "s" is left alone. */
export function plural(kind: string) {
  const words = kind.replace(/_/g, ' ');
  if (/[^aeiou]y$/.test(words)) return `${words.slice(0, -1)}ies`;
  return /[^s]s$/.test(words) ? words : /(ss|x|z|ch|sh)$/.test(words) ? `${words}es` : `${words}s`;
}
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "a, b and c", in the words of Handroll and not of the browser's language. */
export const list = (items: string[], type: 'conjunction' | 'disjunction' = 'conjunction') => new Intl.ListFormat('en-GB', { type }).format(items);

/** One thing a request lets an app do: what the owner reads large, and the smaller words under it, each on a line of its own. */
export interface CanLine {
  icon: 'save' | 'clock' | 'bell' | 'web' | 'device' | 'phone' | 'ai' | 'code' | 'same';
  text: string;
  note?: string | string[];
}

// A key the owner called "Garmin key" reads "the Garmin key", not "the Garmin key key"; a connection likewise.
export const called = (name: string, what = 'key') => `the ${name.replace(RegExp(` +${what}$`, 'i'), '')} ${what}`;
/** What removing or saving a key or a connection did, and where to end access that a service may still accept. */
export function didWith(did: 'Removed' | 'Saved', name: string, connection: boolean, left: LeftAccess | null) {
  const done = `${did} ${called(name, connection ? 'connection' : 'key')}.`;
  if (!left) return done;
  const what = did === 'Removed' ? 'it' : 'the connection it replaced';
  return left.shared
    ? `${done} The service may still accept ${what}, and another connection may use the same sign-in: ending it in your account at ${left.at} can end both.`
    : `${done} The service may still accept ${what}: end that in your account at ${left.at}.`;
}
/** How a script uses a key at a site. A key with a `token_path` is sent only to that path, and buys the token each request carries. */
function keyed({ secret, token_path }: HostGrant, connections: readonly string[]) {
  if (secret === undefined) return [];
  if (connections.includes(secret)) return [`Using ${called(secret, 'connection')} you set up`];
  return [token_path === undefined ? `Using ${called(secret)} you saved` : `Trading ${called(secret)} you saved for a short-lived token there`];
}
/** One site a script may contact, how, and with which key. GET reads, POST, PUT and PATCH send, DELETE deletes. `of` is how many it may contact in all. */
export const contacts =
  (connections: readonly string[], of: number) =>
  (host: HostGrant): CanLine => {
    const by = host.methods ?? ['GET'];
    const does = [by.includes('GET') && 'read from', by.some((m) => m.startsWith('P')) && 'send to', by.includes('DELETE') && 'delete at'].filter(
      (d) => d !== false,
    );
    return {
      icon: 'web',
      text: cap(`${list(does)} ${host.host}`),
      note: [...keyed(host, connections), of === 1 ? 'The only website it can contact' : `One of the only ${of} websites it can contact`].join('. '),
    };
  };

/** Part of what a script may do: the whole of a grant set, what a change adds to one, or what it keeps. */
interface Part {
  schedule: unknown;
  on: string[];
  read: string[];
  write: string[];
  notify?: boolean;
  ai?: boolean;
  hosts: HostGrant[];
}
const partOf = (g: ScriptGrants): Part => ({
  schedule: g.schedule,
  on: [...new Set(g.on_record)],
  read: kindsGranted(g.records, 'read'),
  write: kindsGranted(g.records, 'write'),
  notify: g.notify,
  ai: g.ai,
  hosts: g.hosts ?? [],
});

/**
 * One line for each thing in `part`: when it runs, with what it reads then, what it changes, notifications, AI and each
 * site. A schedule is worded by the Worker (`words`); without its words it reads "on a schedule".
 */
function worded(part: Part, connections: readonly string[], words = 'on a schedule', of = part.hosts.length): CanLine[] {
  const { schedule, on, read, write } = part;
  const when = [schedule && words, on.length && `when your ${list(on.map(plural), 'disjunction')} change`].filter(Boolean).join(' and ');
  const reads = read.length > 0 && `your ${list(read.map(plural))}`;
  return [
    when && { icon: 'clock', text: `Run by itself ${when}`, ...(reads && { note: `It reads ${reads} when it does` }) },
    !when && reads && { icon: 'save', text: `Read ${reads} by itself` },
    write.length && { icon: 'save', text: `Add, change and delete your ${list(write.map(plural))} by itself` },
    part.notify && { icon: 'bell', text: 'Send you notifications' },
    part.ai && { icon: 'ai', text: 'Use AI to sort and decide' },
    ...part.hosts.map(contacts(connections, of)),
  ].filter(Boolean) as CanLine[];
}

/**
 * What a script's grants let it do, as the lines the owner reads. Every surface that shows grants (the consent screen,
 * the app's Inside screen) words them with this. `connections` names the owner's keys that are connections to a service
 * (`ConnectorKeyView.connection`), so a host that uses one says so; any other name reads as a key. `words` is the
 * schedule of `grants` as the Worker words it (`ScriptState.schedule_words`).
 */
export function grantLines(grants: ScriptGrants, connections: readonly string[] = [], words?: string): CanLine[] {
  const part = partOf(grants);
  const lines = worded(part, connections, words);
  if (!lines.length) return [{ icon: 'clock', text: 'Do nothing by itself' }];
  if (!part.schedule && !part.on.length) {
    lines.forEach((l) => (l.text = l.text.replace(/ by itself$/, '')));
    lines.unshift({ icon: 'clock', text: 'Run only when you or an agent starts it' });
  }
  if (!part.read.length && !part.write.length) lines[0]!.note = 'It cannot read or change what you saved';
  return lines;
}

/** Whether a host in a new grant set reaches further than `before` let it: it is new, or gains a method or a key, or its key's `token_path` changes. */
const gainsHost = (before: ScriptGrants) => (host: HostGrant) => {
  const was = before.hosts?.find((h) => h.host === host.host);
  return (
    !was ||
    (host.methods ?? ['GET']).some((m) => !(was.methods ?? ['GET']).includes(m)) ||
    (host.secret !== undefined && (host.secret !== was.secret || host.token_path !== was.token_path))
  );
};

/**
 * What `after` adds to `before`, and what it keeps of it, in the words of `grantLines`: together they say everything
 * `after` allows. A schedule that differs, and a host that gains a method or a key, is new, worded in full as it will be.
 * Neither has a line for what is absent ("only when you or an agent starts it"), which beside the other would be false.
 */
export function grantChange(
  before: ScriptGrants,
  after: ScriptGrants,
  connections: readonly string[] = [],
  words?: string,
): { added: CanLine[]; kept: CanLine[] } {
  const [was, now] = [partOf(before), partOf(after)];
  const same = JSON.stringify(was.schedule) === JSON.stringify(now.schedule);
  // A kind it could change was already readable.
  const readable = [...was.read, ...was.write];
  const gains = gainsHost(before);
  const half = (added: boolean) => {
    const pick = (to: string[], from: string[]) => to.filter((kind) => from.includes(kind) !== added);
    return worded(
      {
        schedule: same !== added && now.schedule,
        on: pick(now.on, was.on),
        read: pick(now.read, readable),
        write: pick(now.write, was.write),
        notify: now.notify && !was.notify === added,
        ai: now.ai && !was.ai === added,
        hosts: now.hosts.filter((host) => gains(host) === added),
      },
      connections,
      words,
      now.hosts.length,
    );
  };
  return { added: half(true), kept: half(false) };
}

/** The push that tells the owner a request waits. `app` is the app it is for, as it is now; null for a new one. */
export function approvalNotice(agentName: string, p: ApprovalPayload, app: { name: string; live_version: number | null } | null) {
  const name = p.type === 'create_app' ? p.app.name : (app?.name ?? 'An app');
  // A first version, an earlier one and one that did not start are no update to the app the owner has.
  const update = p.type === 'publish' && !p.failed && !!app?.live_version && p.version > app.live_version;
  const what =
    p.type === 'create_app' && !p.from
      ? `${agentName} wants to make this app`
      : update
        ? `${agentName} wants to make it live`
        : approvalHeadline(agentName, p, app?.name);
  return { title: update ? `${name} has an update for you` : `${name} needs your yes`, body: `${what}. Tap to approve.` };
}
