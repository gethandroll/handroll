/// <reference types="vite/client" />
// Ready-made apps: examples/<name>/app.json (create_app's arguments, "about" among them) and the app's files beside it,
// with sample.json, the records its demo starts from, where it has a demo (src/hosting/public.ts). Bundled at build
// time as text. An agent reads an example over MCP, and an idea's page on Explore adds one as it is for the owner.
import { CoreError, type CreateAppInput } from './contract';
import { publicHost } from './host';

export interface Example {
  name: string;
  /** The app's sentence on what it does, as `app.about` holds it: `get_example` shows it. */
  about: string;
  app: CreateAppInput;
  files: Record<string, string>;
  /** The records its demo starts from (sample.json), or null: such an example has no demo. An app added from it gets none. */
  samples: Sample[] | null;
}

export interface Sample {
  kind: string;
  data: Record<string, unknown>;
}

const sources = import.meta.glob('../examples/*/**/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const examples: Record<string, Example> = {};
for (const [source, text] of Object.entries(sources)) {
  const [name, ...rest] = source.replace('../examples/', '').split('/');
  const path = rest.join('/');
  const example = (examples[name] ??= { name, about: '', app: {} as CreateAppInput, files: {}, samples: null });
  if (path === 'app.json') {
    const app = JSON.parse(text) as CreateAppInput & { about: string };
    Object.assign(example, { about: app.about, app });
  } else if (path === 'sample.json') example.samples = JSON.parse(text) as Sample[];
  else example.files[path] = text;
}

/** An example with samples to start from, which anyone may use with no account: a demo (src/hosting/public.ts). */
export type Demo = Example & {
  samples: Sample[];
  /** Whether Explore has the app too. */
  explore: boolean;
};

/** The username demos are under, one nobody can take (src/core/reserved-names.ts). */
export const DEMO_USER = 'handroll';

/** The demo of the example called `name`, or null. `demoAt` in src/core/try-pages.ts knows the try pages too. */
export function demoOf(name: string): Demo | null {
  const example = Object.hasOwn(examples, name) ? examples[name] : undefined;
  return example?.samples ? { ...example, samples: example.samples, explore: true } : null;
}

/** The host of the demo called `name`: the page people open, or with `frame` the app inside it. */
export const demoHost = (env: Pick<Env, 'BASE_HOST' | 'ENV_SUFFIX'>, name: string, frame = false) => publicHost(env, name, DEMO_USER, frame);

/** The example called `name`, or a 404 that lists the ones there are. */
export function exampleNamed(name: string): Example {
  const example = Object.hasOwn(examples, name) ? examples[name] : undefined;
  if (!example) throw new CoreError(404, 'not_found', `No example "${name}". The examples are: ${Object.keys(examples).join(', ')}.`);
  return example;
}
