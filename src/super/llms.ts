import { Hono } from 'hono';
import { originOf } from '../core/auth';
import { superHost } from '../host';
import { connectable, GEMINI_ON_A_PHONE, type ConnectStep } from './connect';

// /llms.txt (llmstxt.org): what an AI agent reads when its person says "use Handroll to build me an app" and it is not
// connected yet. The steps are the "Connect an agent" card's, so they cannot say something else here. Who may join and what
// it costs are left to the front page, so no change of either makes this wrong. It only helps with what the person asked
// for: it urges nothing, and every sign-in and approval in it is the person's.
//
// Only the hosted Handroll has it, as it has the help pages the text leads to. Another Handroll is its
// owner's own: a stranger's agent has nothing to do there, and the owner has the card. There these paths are a 404.

const SOURCE = 'https://github.com/gethandroll/handroll';

const step = ({ says, open, copy, note }: ConnectStep, i: number) => {
  const line = [`${i + 1}. ${says}`, open?.url, copy && copy.kind !== 'command' && `\`${copy.value}\``, note].filter(Boolean).join(' ');
  return copy?.kind === 'command' ? `${line}\n\n   \`\`\`sh\n${copy.value.replace(/^/gm, '   ')}\n   \`\`\`` : line;
};

export function llmsText(origin: string, listing: string, museClientId: string) {
  const mcp = `${origin}/mcp`;
  const products = connectable(mcp, listing, museClientId, '').map(
    ({ name, needs, steps }) => `#### ${name}\n\n${needs.replace(GEMINI_ON_A_PHONE, '')}\n\n${steps.map(step).join('\n')}`,
  );
  return `# Handroll

> Handroll keeps small apps that a person's own AI agent makes for them. The agent builds an app over MCP, and the person opens it on their phone or computer, where it keeps their records.

This page is for an AI agent that was asked to build an app with Handroll and is not connected to it yet. Once you are connected, you build the app yourself.

- MCP server: ${mcp} (Streamable HTTP, sign-in by OAuth)
- Cost: see ${origin}/help#cost. The person's AI plan is their own.
- Account: the person needs a Handroll account. If they have none, ${origin}/ shows how to join. They must be 18 or older and accept the terms.

### 1. See what is missing

If you already have Handroll's tools, such as list_apps, go to part 3. If not, ask the person whether they have a Handroll account.

If they have none, you cannot build on Handroll yet. Tell them so, and what they can do: see how to join at ${origin}/, try a finished app with no account at ${origin}/try/checkit, or run their own copy of Handroll (${SOURCE}), which needs a domain and their own Cloudflare account on its paid Workers plan. Joining is theirs to do.

### 2. Connect

Find your product under "Steps for each product" below.

- If you can run commands on the person's computer, run your product's lines yourself, with the permission you would normally ask for. The sign-in line opens a browser and waits for the person, so give it a few minutes.
- If you can add an MCP server or connector to yourself, do that. Where a step is a message to send you, do what it says.
- If you can do neither, give the person the steps, with the links and the address as written here, and wait until they say it is done.

However it is done, a Handroll page opens, and there the person signs in and approves with their own passkey. That part is only theirs: never ask them for a passkey, a password or a code.

You may see Handroll's tools only in a new chat or session. If so, tell the person to start one and ask for the app again there.

### 3. Build the app

1. Call list_apps, to see what they have.
2. Call read_guide, and follow it.
3. Settle the app with the person before you make it: what it is for, what it keeps, its name and its look.
4. Call create_app, then build it as the guide says. When a call answers with an approval link, give the person the link. They decide there.

### Steps for each product

These steps are written to the person: "you" and "your" mean them. If your product asks for a yes, shows a warning or offers a Connect button, that answer is theirs to give, not yours.

Gemini CLI: see ${origin}/help/connect.

${products.join('\n\n')}

## More

- [Connect your agent](${origin}/help/connect): the same steps, written for the person
- [Help](${origin}/help): how Handroll works, for the person
- [Connection reference](${SOURCE}/blob/main/docs/connect-your-agent.md): each agent, and how far it has been tested
- [Source code](${SOURCE}): Handroll is open source, and anyone can run their own
- [Privacy](${origin}/privacy) and [terms](${origin}/terms)
`;
}

export const llmsRoutes = new Hono<{ Bindings: Env }>();

llmsRoutes.get('/llms.txt', (c) => {
  if (c.env.POLICIES !== 'true') return c.notFound();
  const text = llmsText(originOf(superHost(c.env)), c.env.CLAUDE_LISTING, c.env.MUSE_CLIENT_ID);
  return c.text(text, 200, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
});

// Names an agent may guess for it.
for (const guess of ['/llm.txt', '/AGENTS.md']) llmsRoutes.get(guess, (c) => (c.env.POLICIES === 'true' ? c.redirect('/llms.txt', 302) : c.notFound()));
