// Product counters: one data point in Workers Analytics Engine each time someone signs up, connects an agent, makes,
// publishes or installs an app, runs a script, asks AI, or comes back on a new day. They answer "which links bring people,
// do they sign up, build, publish and come back, and with which agent and on which kind of device?" and nothing else. A
// point carries the event's name, the owner's id and, where there is one, the app's id. Three short labels from fixed
// sets go with some of them: a sign-up's source, the label of the link the person arrived by (`?ref=producthunt`), a channel and
// never a person; the platform of the device the request came from (iPhone or iPad, Android, desktop), read from its
// user agent and never kept as sent; and the kind of agent that connected (Claude, ChatGPT, Gemini, other). Never an
// address, a referrer, a user agent, a country, a username or anything an app holds. The answer to the one-time
// week-one question is two more labels from fixed sets (what the owner would have used instead, and whether they would
// pay), never anything typed; so is each step of a tip in an owner's first four weeks (which tip, and whether it was told,
// answered, done or turned off), never its app; a notification that reached none of the owner's devices is counted with
// its app's id. The opening of a demo, the asking for its app and the adding of it are
// counted with the example's name and never with whose they are, and an opening of the home page by a visitor with the
// label of their link and the platform. The binding is optional: a Handroll without COUNTERS
// counts nothing, and a write that fails is dropped, so counting never fails or slows a request.
import type { Instead, Owner, Pay, Platform, Tip } from '../contract';

export type Counted = 'app_created' | 'app_published' | 'app_installed' | 'script_run' | 'ai_call' | 'browser_run' | 'active';

/** What happened to a tip, in the order it can: told as a card, as a notification, or as one that reached no device; then answered; then done or not; or tips turned off. */
export type TipStep = 'card' | 'push' | 'unreached' | 'tapped' | 'not_now' | 'did' | 'did_not' | 'off';

/** The kind of agent that connected: a label of four, never the name the client gives itself. */
export type AgentClient = 'claude' | 'chatgpt' | 'gemini' | 'other';

/** What a counter needs of the Worker's env: the dataset, when this Handroll has one. */
export type CountersEnv = { COUNTERS?: AnalyticsEngineDataset };

/**
 * One data point: `blob1` the event, `blob2` the app's id, `blob3` the label of the link, `blob4` the platform, `blob5`
 * the agent client, `blob6` and `blob7` the week-one answer's `instead` and `pay` labels on `week_one` points, and the
 * tip and its step on `tip` points, each '' where it has none; `index1` the owner's id, `home` for an opening of the
 * home page, or `demo` for a demo's opening, the asking for its app and the adding of it, whose `blob2` is the example's
 * name. Analytics Engine samples by index, so keying by owner keeps one owner's events together. `writeDataPoint`
 * returns at once and is not awaited.
 */
function write(
  env: CountersEnv,
  index: Owner | 'demo' | 'home',
  blobs: [
    event: string,
    appId: string,
    source: string,
    platform: Platform,
    client: AgentClient | '',
    instead: Instead | Tip | 'dismissed' | '',
    pay: Pay | TipStep | 'dismissed' | '',
  ],
) {
  try {
    env.COUNTERS?.writeDataPoint({ blobs, indexes: [index] });
  } catch (error) {
    console.warn('counter not written', blobs[0], error);
  }
}

/** An event of the owner's, or of one of their apps, with the platform of the device it came from when it came from one. */
export function count(env: CountersEnv, event: Counted, owner: Owner, appId?: string, platform: Platform = '') {
  write(env, owner, [event, appId ?? '', '', platform, '', '', '']);
}

/**
 * A sign-up, with the source the account joined from, or '' when it came by no `?ref=` link. Only the sign-up carries
 * it: the other events are split by source by matching their owner to this one.
 */
export function signedUp(env: CountersEnv, owner: Owner, source: string, platform: Platform) {
  write(env, owner, ['signup', '', source, platform, '', '', '']);
}

/** An agent connected: its OAuth code was redeemed and it can call the MCP server. */
export function agentConnected(env: CountersEnv, owner: Owner, client: AgentClient) {
  write(env, owner, ['agent_connected', '', '', '', client, '', '']);
}

/** The owner answered the week-one card, or dismissed it: then both labels are `dismissed`. */
export function weekOneAnswer(env: CountersEnv, owner: Owner, instead: Instead | 'dismissed', pay: Pay | 'dismissed') {
  write(env, owner, ['week_one', '', '', '', '', instead, pay]);
}

/**
 * One step of a tip: `blob6` the tip and `blob7` the step, on a `tip` point, where a `week_one` point holds the answer's
 * two labels. The tip is '' for `off`. No app, name or text goes with it.
 */
export function tip(env: CountersEnv, owner: Owner, tip: Tip | '', step: TipStep) {
  write(env, owner, ['tip', '', '', '', '', tip, step]);
}

/**
 * Someone opened the demo of an example. There is no owner, so the index is `demo`: with it go the example's name, the
 * label of the link they came by ('' without one) and the platform, and nothing that tells one visitor from another.
 */
export function demoOpened(env: CountersEnv, example: string, source: string, platform: Platform) {
  write(env, 'demo', ['demo_opened', example, source, platform, '', '', '']);
}

/** Someone asked for a demo's app: `how` is the agent they picked, or `account`. Counted as its opening is: they may have no account. */
export function demoAsked(env: CountersEnv, example: string, how: string, platform: Platform) {
  write(env, 'demo', ['demo_asked', example, how, platform, '', '', '']);
}

/** The app someone asked for in its demo was added to their account, as they connected an agent. It says no more than the asking does: not whose. */
export function demoKept(env: CountersEnv, example: string) {
  write(env, 'demo', ['demo_kept', example, '', '', '', '', '']);
}

/** A visitor opened the home page, by a link with this label ('' without one). As with a demo's opening, nothing tells one visitor from another. */
export function homeOpened(env: CountersEnv, source: string, platform: Platform) {
  write(env, 'home', ['home_opened', '', source, platform, '', '', '']);
}

/** A notification from one of the owner's apps reached none of their devices. */
export function notifyUnreached(env: CountersEnv, owner: Owner, appId: string) {
  write(env, owner, ['notify_unreached', appId, '', '', '', '', '']);
}

/**
 * The platform of the device that sent `req`, from its user agent: an iPhone or iPad, Android, else desktop. Handroll's
 * own apps add `HandrollApp` to their web view's: on Android it also says Android, and on an iPad the web view says it
 * is a Mac, so `HandrollApp` without Android is the iOS app. An iPad in Safari's desktop mode also says it is a Mac, and
 * outside the app nothing tells it apart, so it is counted as desktop.
 */
export function platformOf(req: Request): Platform {
  const ua = req.headers.get('user-agent') ?? '';
  if (/\bAndroid\b/.test(ua)) return 'android';
  if (/\b(iPhone|iPad|iPod|HandrollApp)\b/.test(ua)) return 'iphone';
  return 'desktop';
}

/** Whether `req` comes from the iOS app, where nothing is made or changed: see `platformOf`. */
export const fromIosApp = (req: Request) => platformOf(req) === 'iphone' && /\bHandrollApp\b/.test(req.headers.get('user-agent') ?? '');

const CLIENTS: [AgentClient, RegExp, string[]][] = [
  ['claude', /\b(claude|anthropic)\b/i, ['claude.ai', 'anthropic.com']],
  ['chatgpt', /\b(chatgpt|openai|codex)\b/i, ['chatgpt.com', 'openai.com']],
  ['gemini', /\bgemini\b/i, ['gemini.google.com']],
];

/**
 * The kind of agent, from the host consent sends the browser back to, else the name the client registered. The host
 * decides first because a client picks its own name; a client on this computer (Claude Code, Codex, Gemini CLI) goes
 * back to localhost, so there its name decides.
 */
export function agentClient(name: string, host: string | null): AgentClient {
  const h = host ?? '';
  return (
    CLIENTS.find(([, , domains]) => domains.some((d) => h === d || h.endsWith(`.${d}`)))?.[0] ?? CLIENTS.find(([, word]) => word.test(name))?.[0] ?? 'other'
  );
}

/**
 * The channels with a short address on the super host, such as /tiktok, for a profile that shows its link whole. Each
 * is the label its sign-ups are counted under, as if the link were `/?ref=tiktok`.
 */
export const CHANNELS = ['tiktok', 'instagram', 'youtube', 'x', 'bluesky', 'reddit'];

const REF = /^[a-z0-9-]{1,32}$/;

/**
 * The `ref` the join screen sends, from its address's `?ref=`, as a source: up to 32 lowercase letters, digits and
 * hyphens, anything else `other`.
 */
export function refSource(ref: string) {
  const s = ref.trim().toLowerCase();
  return REF.test(s) ? s : 'other';
}

// The owners this isolate already counted as active today, on each platform. A Worker runs in many isolates, so an
// owner can be counted more than once a day; the daily query counts distinct owners, which absorbs that. It only keeps
// writes rare.
let today = '';
const seen = new Set<string>();

/** The owner used Handroll today: in the super app or one of their installed apps (on `platform`), or through an agent (''). */
export function active(env: CountersEnv, owner: Owner, platform: Platform, now = Date.now()) {
  if (!env.COUNTERS) return;
  const day = new Date(now).toISOString().slice(0, 10);
  if (day !== today) {
    today = day;
    seen.clear();
  }
  const key = `${owner} ${platform}`;
  if (seen.has(key)) return;
  seen.add(key);
  count(env, 'active', owner, undefined, platform);
}
