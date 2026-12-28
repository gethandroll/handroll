import { McpServer, ResourceNotFoundError, ResourceTemplate, preloadSchemas } from '@modelcontextprotocol/server';
import { env as workerEnv } from 'cloudflare:workers';
import { CoreError } from '../contract';
import { originOf } from '../core/auth';
import { agentPaused, type Limit } from '../core/reads';
import { superHost } from '../host';
import { counted } from './counted';
import { EXAMPLE_URI, exampleDocument, examples } from './examples';
import { CHATGPT_INSTRUCTIONS, SERVER_INSTRUCTIONS, costWords } from './instructions';
import { listed } from './listing';
import { skills } from './skills';
import { attachTasks } from './tasks';
import { agent, forChatGPT, refused, throughChatGPT, tools } from './tool';
// Each of these adds its tools to the list, in the order `tools/list` gives them.
import './tools/apps';
import './tools/records';
import './tools/scripts';
import './tools/git';
import './tools/account';
import './tools/examples';
import './tools/routines';
import './tools/browser';

// The MCP server: one fresh instance per request, every tool a thin caller of core. It speaks the 2026-07-28 revision
// of the protocol, which has no session and no handshake: each request says who the client is and what it can do, and
// is answered on its own. Requests of the earlier revisions are answered by the same instance through the handler's
// stateless lane (routes.ts).

const env = workerEnv as Env;

// Built while the isolate starts, not during its first request.
preloadSchemas();

const origin = originOf(superHost(env));

/** How long a client may keep what changes only with a deploy: the tool list, the examples, what the server says of itself. */
const HOUR = { ttlMs: 3_600_000 };
/** The same for every user: a shared cache may keep it too. The tool list is not: it differs by the agent asking (`WITHHELD_FROM_CHATGPT`). */
const SHARED = { ...HOUR, cacheScope: 'public' } as const;

/** Who this server is, for a client's list of connections. The icons are served by the super host, the server's own origin. */
const INFO = {
  name: 'handroll',
  title: 'Handroll',
  version: '2.0.0',
  description: 'A personal app platform: small web apps on your phone and the records they keep, built and looked after by your own agent.',
  websiteUrl: origin,
  icons: [
    { src: `${origin}/brand/app-icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
    { src: `${origin}/brand/app-icon-512.png`, mimeType: 'image/png', sizes: ['512x512'] },
    { src: `${origin}/brand/app-icon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
  ],
};

/** `paused`: the limit that paused the agent asking, and every tool answers with that. */
export async function createServer(paused?: Limit) {
  // An agent connected through ChatGPT has no shell, and a store's review refuses a tool that returns a credential, so
  // it is offered no git tool and no text that names one; a call to a tool it is not offered is a call to one that
  // does not exist.
  const chatgpt = throughChatGPT();
  const server = new McpServer(INFO, {
    instructions: (chatgpt ? CHATGPT_INSTRUCTIONS : SERVER_INSTRUCTIONS) + (env.POLICIES === 'true' ? costWords(origin) : ''),
    // Every list is fixed by the deploy: no client needs to hold a stream open for a change that cannot come. The
    // instructions and the tools differ by the agent asking, so those are kept an hour but not shared.
    capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
    cacheHints: { 'server/discover': HOUR, 'tools/list': HOUR, 'resources/list': SHARED, 'resources/templates/list': SHARED },
  });

  for (const offered of tools) {
    const t = chatgpt ? forChatGPT(offered) : offered;
    if (!t) continue;
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: t.description,
        inputSchema: listed(t.input),
        ...(t.output && { outputSchema: listed(t.output) }),
        annotations: { title: t.title, ...t.annotations },
        ...(t.meta && { _meta: t.meta }),
      },
      async (args, ctx) => {
        if (paused) return refused(agentPaused(env, paused));
        const actor = agent();
        const result = await t.run(args as never, { actor, env, ctx }).catch((error: unknown) => {
          if (error instanceof CoreError) return refused(error);
          throw error;
        });
        return counted(env, actor, t, args as { app?: string }, result);
      },
    );
  }

  // The authoring guide as a skill: Skills over MCP.
  (await skills(!chatgpt)).attach(server);

  // A call that waits for the owner's approval, followed as a task: the Tasks extension.
  attachTasks(server, env, paused);

  // Ready-made apps: create_app's arguments and the files, as one JSON document per example.
  const exampleUri = (name: string) => EXAMPLE_URI.replace('{name}', name);
  server.registerResource(
    'example',
    new ResourceTemplate(EXAMPLE_URI, {
      list: async () => ({
        resources: Object.values(examples).map((e) => ({
          uri: exampleUri(e.name),
          name: e.name,
          title: e.app.name,
          description: e.about,
          mimeType: 'application/json',
          annotations: { audience: ['assistant' as const], priority: 0.5 },
        })),
      }),
    }),
    {
      title: 'Example apps',
      description: 'Working apps to start from: create_app arguments ("app") and write_app_files files ("files"). Adapt them to what the user asked for.',
      mimeType: 'application/json',
      cacheHint: SHARED,
    },
    async (uri, { name }) => {
      const example = examples[String(name)];
      if (!example) throw new ResourceNotFoundError(uri.href, `No example "${name}". List resources to see the examples.`);
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(exampleDocument(example)) }],
      };
    },
  );

  return server;
}
