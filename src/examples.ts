/// <reference types="vite/client" />
// Ready-made apps: examples/<name>/app.json (create_app's arguments, "about" among them) and the app's files beside it.
// Bundled at build time as text. An agent reads an example over MCP, and an idea's page on Explore adds one as it is
// for the owner.
import type { CreateAppInput } from './contract';

export interface Example {
  name: string;
  /** The app's sentence on what it does, as `app.about` holds it: `get_example` shows it. */
  about: string;
  app: CreateAppInput;
  files: Record<string, string>;
}

const sources = import.meta.glob('../examples/*/**/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const examples: Record<string, Example> = {};
for (const [source, text] of Object.entries(sources)) {
  const [name, ...rest] = source.replace('../examples/', '').split('/');
  const path = rest.join('/');
  const example = (examples[name] ??= { name, about: '', app: {} as CreateAppInput, files: {} });
  if (path === 'app.json') {
    const app = JSON.parse(text) as CreateAppInput & { about: string };
    Object.assign(example, { about: app.about, app });
  } else example.files[path] = text;
}
