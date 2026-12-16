/// <reference types="vite/client" />
// Ready-made apps: examples/<name>/app.json (create_app's arguments, "about" among them) and the app's files beside it.
// Bundled at build time as text. What is not text (WebAssembly, a library's bundle) is named in the example's vendor.json,
// made by `pnpm build:examples` and served as a static file, never held in the Worker. An agent reads an example over MCP,
// and an idea's page on Explore adds one as it is for the owner.
import type { CreateAppInput } from './contract';

/** A file the build made: its path in the app, what its bytes must be, and the package and version it came from. */
export interface VendorFile {
  path: string;
  size: number;
  sha256: string;
  from: string;
}

export interface Example {
  name: string;
  /** The app's sentence on what it does, as `app.about` holds it: `get_example` shows it. */
  about: string;
  app: CreateAppInput;
  files: Record<string, string>;
  vendor: VendorFile[];
}

const sources = import.meta.glob('../examples/*/**/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const [made = {}] = Object.values(
  import.meta.glob('../web/public/_examples/list.json', { import: 'default', eager: true }) as Record<string, Record<string, VendorFile[]>>,
);

export const examples: Record<string, Example> = {};
for (const [source, text] of Object.entries(sources)) {
  const [name, ...rest] = source.replace('../examples/', '').split('/');
  const path = rest.join('/');
  const example = (examples[name] ??= { name, about: '', app: {} as CreateAppInput, files: {}, vendor: made[name] ?? [] });
  if (path === 'app.json') {
    const app = JSON.parse(text) as CreateAppInput & { about: string };
    Object.assign(example, { about: app.about, app });
  } else if (path === 'vendor.json') {
    if (!made[name]) throw new Error(`The vendor files of the example "${name}" are not made: run \`pnpm build:examples\``);
  } else example.files[path] = text;
}
