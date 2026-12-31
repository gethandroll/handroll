import { LIMITS } from '../contract';
import { claudeConnect, LINKED_AGENTS, MORE_PICKS, PICKS } from '../agents';

// What the "Connect an agent" card shows once an agent is picked (web/src/connect.tsx). It is sent when the card opens, so
// none of it is in the super app's JavaScript. Every step follows the agent's own documentation, except Muse's, which are
// what a person saw when they connected it. How far a person got with each is in CLIENTS and docs/connect-your-agent.md.

export interface ConnectStep {
  /** One sentence or two. A part between `**` is bold: the name of a button or menu, as the agent spells it. */
  says: string;
  /** Opens the agent where the step is done. */
  open?: { label: string; url: string };
  /** Something to copy, shown as what it is: an address, a Client ID, a message to an agent, or lines for a terminal. */
  copy?: { kind: 'address' | 'client-id' | 'message' | 'command'; value: string; button: string };
  /** Said under the step. */
  note?: string;
}

interface Guide {
  /** What it takes, such as a plan or a computer: said before the steps. */
  needs: string;
  /** Empty when this Handroll cannot connect the agent yet, which `needs` then says. */
  steps: ConnectStep[];
  /** What is left to do in the agent once it is connected. */
  next: string;
  /** The agent with a first message typed in, for one that has such a link. */
  start?: string;
}

/** Makes sense only on the card, so /llms.txt (src/super/llms.ts) leaves it out. */
export const GEMINI_ON_A_PHONE = ' On a phone now? Open Handroll on the computer and pick Gemini there.';
const UNTRIED = 'We have not tried this yet.';
const PASSKEY = 'Handroll opens. **Approve with your passkey.**';
const opens = (label: string, url: string) => ({ label: `Open ${label}`, url });
const ask = (name: string) => `In a chat with ${name}, ask for the app you want.`;
const at = (name: string) => `In a new ${name} chat, type @ and pick Handroll.`;
/** Grok Bot's own page, whose "Open in Grok Bot" button types the message in the app for the person to send. */
const grokBot = (message: string) => `https://cursor.com/grok-bot/link/v1/prompt?text=${encodeURIComponent(message)}`;

/** The steps for one kind of terminal agent: two lines, the second of which signs in. */
const terminal = (name: string, lines: string): Guide => ({
  needs: `${UNTRIED} It needs a computer with ${name} on it.`,
  steps: [
    { says: 'In a terminal, run these two lines.', copy: { kind: 'command', value: lines, button: 'Copy both lines' } },
    { says: 'Handroll opens in your browser. **Approve with your passkey.**' },
  ],
  next: `Start ${name} and ask for the app you want.`,
});

/** This Handroll's pages in its agents' own directories (the vars CLAUDE_LISTING and CHATGPT_LISTING), each empty without one. */
export interface Listings {
  claude: string;
  chatgpt: string;
}

export const listingsOf = (env: { CLAUDE_LISTING: string; CHATGPT_LISTING: string }): Listings => ({
  claude: env.CLAUDE_LISTING,
  chatgpt: env.CHATGPT_LISTING,
});

function guides(mcpUrl: string, listings: Listings, museClientId: string, starter: string): Record<string, Guide> {
  const address = { kind: 'address', value: mcpUrl, button: 'Copy address' } as const;
  const message = (value: string) => ({ kind: 'message', value, button: 'Copy message' }) as const;
  const toGrokBot = `Add an MCP server named Handroll at ${mcpUrl}`;
  const start = (id: string) => LINKED_AGENTS.find((a) => a.id === id)!.open(starter);
  return {
    claude: {
      needs: 'Works on any plan. On Team or Enterprise, an owner adds Handroll first.',
      steps: [
        { says: 'Open Claude, where Handroll is ready to add.', open: opens('Claude', claudeConnect(mcpUrl, listings.claude).url) },
        { says: `${listings.claude ? 'Choose **Connect to Claude** or **Add**, whichever it shows.' : 'Choose **Add**, then **Connect**.'} ${PASSKEY}` },
        { says: 'In a chat, open the **+** menu and turn Handroll on.' },
      ],
      next: 'In a Claude chat, open the + menu and turn Handroll on.',
      start: start('claude'),
    },
    chatgpt: {
      ...(listings.chatgpt
        ? {
            needs:
              'It works on Plus. On another plan, or in some countries, ChatGPT may not offer it. On Business, Enterprise or Edu, an admin may have to allow Handroll first.',
            steps: [
              { says: 'Open Handroll’s page in ChatGPT.', open: opens('ChatGPT', listings.chatgpt) },
              { says: `Choose **Install plugin** or **Connect**. If it then shows **Connect**, choose that too. ${PASSKEY}` },
              { says: 'In a new chat, type **@** and pick Handroll.' },
            ],
          }
        : {
            needs: 'It works on Plus. On Business, Enterprise or Edu, an admin adds it first. Set it up on a computer.',
            steps: [
              { says: 'Open ChatGPT’s plugins. Choose **Add**, then **Add custom MCP server**.', open: opens('ChatGPT', 'https://chatgpt.com/plugins') },
              { says: 'Name it Handroll. Under **Connection**, paste this address.', copy: address },
              { says: 'To sign in, choose **OAuth**. Tick the box under the warning, then choose **Create as a plugin**.' },
              { says: `Install it. ${PASSKEY}` },
              { says: 'In a new chat, type **@** and pick Handroll.' },
            ],
          }),
      next: at('ChatGPT'),
      start: start('chatgpt'),
    },
    grok: {
      needs: `${UNTRIED} It works on any plan. On Business or Enterprise, an admin adds it first.`,
      steps: [
        { says: 'Open Grok’s connectors. Choose **New Connector**, then **Custom**.', open: opens('Grok', 'https://grok.com/connectors') },
        { says: 'Paste this address.', copy: address },
        { says: PASSKEY },
      ],
      next: ask('Grok'),
    },
    'grok-bot': {
      needs: 'Needs the Grok Bot app, which is apart from Grok and comes with some paid plans.',
      steps: [
        {
          says: 'Send Grok Bot this message.',
          open: opens('Grok Bot', grokBot(toGrokBot)),
          copy: message(toGrokBot),
          note: 'On the page that opens, choose Open in Grok Bot, and it is typed for you. If nothing is typed, copy it and paste it.',
        },
        { says: 'Say yes if it asks, and choose **Connect** if it shows that.' },
        { says: `${PASSKEY} Do it within 10 minutes.` },
      ],
      next: ask('Grok Bot'),
      start: grokBot('In Handroll, make me a new app. Ask me what it should do.'),
    },
    muse: museClientId
      ? {
          needs: 'You must be signed in to Muse in your browser first, even if you have the Muse app.',
          steps: [
            {
              says: 'In a chat, send Muse this message.',
              open: opens('Muse', 'https://muse.ai'),
              copy: message(`Create a custom connector named Handroll for ${mcpUrl} (Streamable HTTP, OAuth).`),
            },
            { says: 'Choose **Connect**. If Muse asks for a name, type Handroll. If it asks for the address, paste this.', copy: address },
            { says: 'Under **Client ID**, paste this. Then choose **Add**.', copy: { kind: 'client-id', value: museClientId, button: 'Copy Client ID' } },
            { says: PASSKEY },
          ],
          next: ask('Muse'),
        }
      : {
          needs:
            'You cannot connect Muse yet. It asks for a Client ID, and this Handroll does not have one. Pick another agent for now. If you run this Handroll yourself, docs/connect-your-agent.md says how to make one.',
          steps: [],
          next: ask('Muse'),
        },
    gemini: {
      needs:
        'Add it on a computer, and then it works on your phone too. Google asks for a personal account, 18 or over, in the US and in English, with history on.' +
        GEMINI_ON_A_PHONE,
      steps: [
        { says: 'Open Gemini’s connected apps.', open: opens('Gemini', 'https://gemini.google.com/apps') },
        { says: 'Under **Custom apps**, paste this address. If there is no box for it, choose **Add a custom app** first.', copy: address },
        { says: `Choose **Next**. ${PASSKEY}` },
        { says: 'In a chat, type **@** and pick Handroll.' },
      ],
      next: at('Gemini'),
    },
    'claude-code': terminal('Claude Code', `claude mcp add --transport http --scope user handroll ${mcpUrl}\nclaude mcp login handroll`),
    codex: terminal('Codex', `codex mcp add handroll --url ${mcpUrl}\ncodex mcp login handroll`),
    other: {
      needs: 'Works with an agent that can connect to other apps and sign in to them.',
      steps: [
        { says: 'In your agent’s settings, find where it connects to other apps. It may say **connectors**, **plugins** or **MCP servers**.' },
        { says: 'Add a custom one, name it Handroll, and paste this address. If it asks how to sign in, choose **OAuth**.', copy: address },
        { says: PASSKEY },
      ],
      next: ask('your agent'),
    },
  };
}

/** The card's own words: over the tiles, under the steps, and in place of both once an account has as many agents as it may. */
export const WORDS = {
  intro: 'Your agent is the AI app you already talk to. Connect it once, and it makes and changes apps for you.',
  back: '**Then come back here.** This page says when it is connected.',
  full: [
    '**No room for another agent**',
    `You have ${LIMITS.user_agents} agents connected, which is the most one account may have.`,
    'Disconnect one in the list above to connect another. Your apps and what is in them stay.',
  ],
};

/** Every agent there is a tile for, in order, each with its steps. `starter` is the first message, for once one is connected. */
export function connectable(mcpUrl: string, listings: Listings, museClientId: string, starter: string) {
  const how = guides(mcpUrl, listings, museClientId, starter);
  const other = PICKS.at(-1)!;
  return [...PICKS.slice(0, -1), ...MORE_PICKS, other].map(({ steps: help, ...pick }) => ({ ...pick, help: `/help/connect#${help}`, ...how[pick.id]! }));
}
