// The links that hand a person over to their agent, and the words they carry. Pure TypeScript with no Worker imports,
// because the super app imports it.

/**
 * The longest address an ask may make. It stays under what the agents' own links are documented to carry (5,000
 * characters at the least) and under the 8,000 or so that many servers allow a request line.
 */
export const ASK_URL_MAX = 4000;

/**
 * The address that opens an agent with a message typed in; `open` makes that address from a message. `words` is the
 * whole ask. When it would make the address longer than `ASK_URL_MAX`, `pointer` goes in its place: one line that
 * names the saved request for the agent to read.
 */
export function askUrl(open: (message: string) => string, words: string, pointer: string) {
  const url = open(words);
  return url.length <= ASK_URL_MAX ? url : open(pointer);
}

/**
 * Agents with a web app that takes a first message in its address, and that address made from a message. `id` is an
 * agent's `opens`, recorded at consent from where the browser went back.
 */
export const LINKED_AGENTS = [
  { id: 'claude', name: 'Claude', open: (message: string) => `https://claude.ai/new?q=${encodeURIComponent(message)}` },
  { id: 'chatgpt', name: 'ChatGPT', open: (message: string) => `https://chatgpt.com/?q=${encodeURIComponent(message)}` },
];

/**
 * The agents a person picks from to connect one, in the order shown. `steps` is the part of /help/connect that says how.
 * `logo` is a file in web/public/agents, unaltered and shown on white, in its own colours. The logos belong to their
 * companies: the public template has no logo files, and there, as for an agent without `logo`, a tile is its name.
 * Keep it small and free of imports: it can be bundled into a page outside the super app.
 */
export const PICKS: { id: string; name: string; steps: string; logo?: string }[] = [
  { id: 'claude', name: 'Claude', steps: 'claude', logo: 'claude.svg' },
  { id: 'chatgpt', name: 'ChatGPT', steps: 'chatgpt', logo: 'chatgpt.svg' },
  { id: 'grok', name: 'Grok', steps: 'grok', logo: 'grok.svg' },
  { id: 'grok-bot', name: 'Grok Bot', steps: 'grok-bot', logo: 'grok-bot.jpg' },
  { id: 'muse', name: 'Muse', steps: 'muse', logo: 'muse.svg' },
  { id: 'other', name: 'Other', steps: 'others', logo: 'other.svg' },
];

/**
 * The agents only the "Connect an agent" card shows, before Other. Claude Code's and Codex's own logos are Claude's and
 * OpenAI's marks beside the name, as a tile has them, so they share those files.
 */
export const MORE_PICKS: typeof PICKS = [
  { id: 'gemini', name: 'Gemini', steps: 'gemini', logo: 'gemini.svg' },
  { id: 'claude-code', name: 'Claude Code', steps: 'claude-code', logo: 'claude.svg' },
  { id: 'codex', name: 'Codex', steps: 'codex', logo: 'chatgpt.svg' },
];

type AskedApp = { name: string; slug: string } | null | undefined;
const askFor = (app: AskedApp) => (app ? `In Handroll, change my app ${app.name} (${app.slug})` : 'In Handroll, make me a new app');

/** What an ask box hands to the agent: the owner's words as typed, after one line that says what they are for. */
export function askPrompt(text: string, app?: AskedApp): string {
  return `${askFor(app)}: ${text}`;
}

/** The same ask for a link too long to carry the words: it names the saved request, for the agent to read them. */
export function askPointer(requestId: string, app?: AskedApp): string {
  return `${askFor(app)}. My words are saved there as request ${requestId}: read them with list_user_requests.`;
}

/** What goes with a report sent from inside an app: it names the saved report, which the agent reads. */
export const reportPrompt = (id: string, app: { name: string }) =>
  `Read what I sent from ${app.name}, ${id}, with list_user_requests. If something is wrong, find the cause and fix it in a draft. If I asked for a change, tell me what you would do first.`;

/**
 * Where a person adds the Handroll at `mcpUrl` to Claude. `listing` is this Handroll's page in Claude's connector
 * directory (the var CLAUDE_LISTING). Without one it is Claude's own "Add custom connector" box with the name and address
 * filled in. Neither adds anything until the person confirms in Claude.
 */
export const claudeConnect = (mcpUrl: string, listing: string) => ({
  url: listing || `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Handroll&connectorUrl=${encodeURIComponent(mcpUrl)}`,
});

/** How far a client got when a person last tried it. Each step includes the ones before it. */
export type ClientReach = 'connected' | 'built' | 'installed';

export interface Client {
  /** The name every surface uses. */
  name: string;
  /** Hosts of the client's own documentation and product. A link on the client's section must be on one. */
  hosts: string[];
  /** The last test by a person, or null before one. `fails` is empty when nothing failed. */
  tested: { on: string; reach: ClientReach; fails: string } | null;
}

/**
 * The clients docs/connect-your-agent.md has a section for, in its order. A test holds the page and
 * every other place that names clients to this list.
 */
export const CLIENTS: Client[] = [
  { name: 'Claude', hosts: ['claude.ai', 'claude.com', 'support.claude.com', 'code.claude.com'], tested: { on: 'Dec 3, 2026', reach: 'installed', fails: '' } },
  { name: 'ChatGPT', hosts: ['chatgpt.com', 'help.openai.com', 'developers.openai.com'], tested: { on: 'Dec 3, 2026', reach: 'installed', fails: '' } },
  { name: 'Gemini', hosts: ['gemini.google.com', 'support.google.com'], tested: { on: 'Dec 3, 2026', reach: 'installed', fails: '' } },
  { name: 'Gemini CLI', hosts: ['geminicli.com', 'developers.googleblog.com'], tested: null },
  { name: 'Codex', hosts: ['learn.chatgpt.com'], tested: null },
  { name: 'Muse', hosts: ['meta.com', 'muse.ai'], tested: { on: 'Dec 23, 2026', reach: 'connected', fails: '' } },
  { name: 'Grok', hosts: ['grok.com', 'docs.grok.com'], tested: null },
  { name: 'Grok Bot', hosts: ['x.ai', 'grok.com', 'cursor.com'], tested: { on: 'Dec 22, 2026', reach: 'connected', fails: '' } },
];
