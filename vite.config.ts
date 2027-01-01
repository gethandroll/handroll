import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { LIMITS } from './src/contract';

// One Vite server runs the Worker and the super app. CLOUDFLARE_ENV picks the wrangler env (scripts set it).
// Root is web/, so the build lands in web/dist/client (super app) and web/dist/handroll (Worker + its wrangler.json).
// PORT is the one local knob: it moves the server and the dev env's hosts together (wrangler.jsonc has 8787).
const PORT = Number(process.env.PORT ?? 8787);
const LOCAL_SUPER = `handroll.localhost:${PORT}`;
const LOCAL_APPS = `apps.localhost:${PORT}`;
const dev = process.env.CLOUDFLARE_ENV === 'dev';
const ARTIFACTS = process.env.ARTIFACTS;
// The commit a Workers Builds build is made from. /healthz reports it, so anything outside can tell which commit is live.
// Read from the clone: WORKERS_CI_COMMIT_SHA holds the branch name, not a commit, when a deploy hook started the build.
const COMMIT = process.env.WORKERS_CI ? execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim() : '';
// The vars most deployments never change. A wrangler.jsonc may leave any of them out and the build gives it this value,
// so the Worker always sees a string. The Deploy to Cloudflare form asks for every var in wrangler.jsonc and takes no
// empty answer: a config that names only BASE_HOST makes a form that asks only for the domain.
const DEFAULT_VARS = {
  SUPER_HOST: '',
  RP_ID: '',
  VAPID_SUBJECT: '',
  ENV_SUFFIX: '',
  APPROVAL_VIEW: 'simple',
  PASSKEY_SIGNAL: 'off',
  AI_GATEWAY: 'handroll-scripts',
  ARTIFACTS: 'off',
  TWA_PACKAGE: '',
  TWA_SHA256_FINGERPRINTS: '',
  TWA_PREFER_PLAY: '',
  IOS_APP_IDS: '',
  POLICIES: '',
  TERMS_START: 'open',
  ABUSE_EMAIL: '',
  PLAY_LINK: '',
  TESTFLIGHT_LINK: '',
  REVIEW_OWNER: '',
  TURNSTILE_SITE_KEY: '',
  CLAUDE_LISTING: '',
  CHATGPT_LISTING: '',
  MUSE_CLIENT_ID: '',
  STORE_CHECK: '',
  BILLING: '',
  STRIPE_PRICES: '',
  STRIPE_PORTAL: '',
  BILLING_GRACE_DAYS: '3',
};
// The domain nobody owns that a new copy's wrangler.jsonc starts with. While BASE_HOST says it, the deploy has no routes.
const NO_DOMAIN = 'example.com';

/** Names the cache of the built `sw.js` in `dir` after everything the worker keeps there, so a build that changes any of it is a new worker. */
export function nameCache(dir: string) {
  const hash = createHash('sha256');
  const kept = ['assets', 'brand'].flatMap((folder) => readdirSync(join(dir, folder), { recursive: true, withFileTypes: true }));
  const files = kept.filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(dir.length + 1));
  for (const file of [...files, 'offline.html', 'offline.css', 'offline.js'].sort()) hash.update(`${file}\0`).update(readFileSync(join(dir, file)));
  const worker = readFileSync(join(dir, 'sw.js'), 'utf8');
  const named = worker.replace("'static-dev'", `'static-${hash.digest('hex').slice(0, 16)}'`);
  if (named === worker) throw new Error("web/public/sw.js no longer names its cache 'static-dev'");
  writeFileSync(join(dir, 'sw.js'), named);
}

export default defineConfig({
  root: 'web',
  plugins: [
    preact(),
    // JSX as `h(type, props, ...children)` rather than the preset's automatic `jsx(type, { ...props, children })`: the same
    // elements in about 1 kB less gzipped JavaScript (`pnpm size`). The names are ones no code of ours declares, so a
    // local `h` cannot shadow them. Types still come from tsconfig's react-jsx with preact's JSX namespace.
    {
      name: 'classic-jsx',
      config: () => ({
        oxc: { jsx: { runtime: 'classic', pragma: '_h', pragmaFrag: '_Fragment' }, jsxInject: "import { h as _h, Fragment as _Fragment } from 'preact'" },
      }),
    },
    // `LIMITS.x` in the super app's code as its value: a build keeps an object whole, and it is 0.7 kB gzipped (`pnpm size`).
    {
      name: 'inline-limits',
      applyToEnvironment: (environment) => environment.name === 'client',
      transform: {
        filter: { id: { exclude: /node_modules/ }, code: 'LIMITS.' },
        handler: (code) =>
          code.replace(/(?<![\w.])LIMITS\.(\w+)/g, (_, name) => {
            if (!Object.hasOwn(LIMITS, name)) throw new Error(`LIMITS has no ${name}`);
            return JSON.stringify(LIMITS[name as keyof typeof LIMITS]);
          }),
      },
    },
    // A constant that holds one string or number as its value wherever it is read, in any module and across several steps:
    // the bundler's own way does less, 0.1 kB gzipped more (`pnpm size`).
    {
      name: 'inline-constants',
      configEnvironment: (name) =>
        name === 'client' ? { build: { rolldownOptions: { optimization: { inlineConst: { mode: 'all', pass: 3 } } } } } : undefined,
    },
    // Vite wraps every `import()` in a helper that first preloads what the file needs, 0.7 kB gzipped (`pnpm size`). The super
    // app's files need nothing but the entry chunk, so the helper is only what a failed import does: tell web/src/main.tsx.
    // A build where some file does need another, or CSS of its own, fails here instead of shipping without it.
    {
      name: 'no-preloads',
      applyToEnvironment: (environment) => environment.name === 'client',
      transform: {
        filter: { id: /^\0vite\/preload-helper\.js$/ },
        handler: () =>
          `export const __vitePreload = (load) => load().catch((error) => {
            dispatchEvent(new Event('vite:preloadError'));
            throw error;
          });`,
      },
      writeBundle(_, bundle) {
        for (const chunk of Object.values(bundle))
          if (chunk.type === 'chunk' && chunk.code.includes('__vite__mapDeps'))
            throw new Error(`${chunk.fileName} preloads files: remove the no-preloads plugin`);
      },
    },
    // The super app's service worker, by the files this build gives it to keep.
    {
      name: 'name-worker-cache',
      applyToEnvironment: (environment) => environment.name === 'client',
      writeBundle: ({ dir }) => nameCache(dir!),
    },
    // State shared with `pnpm migrate:local`, which runs wrangler from the repo root.
    // remoteBindings off: local runs never reach Cloudflare. The only remote binding is AI, which then throws
    // "Binding AI needs to be run remotely" when called; a script's AI call can only be tried on a deployed Worker.
    // Artifacts (the REPOS binding) is the local simulator: the dev env sets `remote: false`, which plugin 1.x needs said.
    // ARTIFACTS=off in the environment runs the local server with versions in git switched off, as a deployed Handroll has them.
    // A config with no routes of its own is routed on its domain and every subdomain of it, both read from BASE_HOST:
    // the domain is written in one place. Wrangler finds the zone from the host, so a subdomain works as BASE_HOST too.
    cloudflare({
      configPath: '../wrangler.jsonc',
      persistState: { path: '../.wrangler/state' },
      remoteBindings: false,
      inspectorPort: 0, // the system picks it: two servers that start at once both find the default free, and one then fails
      config: ({ vars = {}, routes, route }) => {
        const host = vars.BASE_HOST;
        const routed = dev || routes?.length || route || typeof host !== 'string' || host === NO_DOMAIN;
        return {
          vars: { ...DEFAULT_VARS, ...vars, COMMIT, ...(dev && { SUPER_HOST: LOCAL_SUPER, BASE_HOST: LOCAL_APPS, ...(ARTIFACTS && { ARTIFACTS }) }) },
          ...(!routed && { routes: [`${host}/*`, `*.${host}/*`] }),
        };
      },
    }),
  ],
  // The page has no modulepreload links (one entry chunk; admin loads with no dependencies), so Vite's polyfill for them never acts.
  build: { modulePreload: { polyfill: false } },
  // The super app logs nothing itself: what goes is the passkey library's notes to developers, 0.3 kB gzipped (`pnpm size`).
  environments: { client: { build: { rolldownOptions: { output: { minify: { compress: { dropConsole: true }, mangle: true, codegen: true } } } } } },
  server: { port: PORT, strictPort: true, allowedHosts: ['.localhost'] },
});
