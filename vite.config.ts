import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { cloudflare } from '@cloudflare/vite-plugin';

// One Vite server runs the Worker and the super app. CLOUDFLARE_ENV picks the wrangler env (scripts set it).
// Root is web/, so the build lands in web/dist/client (super app) and web/dist/handroll (Worker + its wrangler.json).
// PORT is the one local knob: it moves the server and the dev env's hosts together (wrangler.jsonc has 8787).
const PORT = Number(process.env.PORT ?? 8787);
const LOCAL = `handroll.localhost:${PORT}`;
const dev = process.env.CLOUDFLARE_ENV === 'dev';
const ARTIFACTS = process.env.ARTIFACTS;
// The commit a Workers Builds build is made from. /healthz reports it, so anything outside can tell which commit is live.
// Read from the clone: WORKERS_CI_COMMIT_SHA holds the branch name, not a commit, when a deploy hook started the build.
const COMMIT = process.env.WORKERS_CI ? execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim() : '';

export default defineConfig({
  root: 'web',
  plugins: [
    preact(),
    // State shared with `pnpm migrate:local`, which runs wrangler from the repo root.
    // remoteBindings off: local runs never reach Cloudflare. The only remote binding is AI, which then throws
    // "Binding AI needs to be run remotely" when called; a script's AI call can only be tried on a deployed Worker.
    // Artifacts (the REPOS binding) is the local simulator: the dev env sets `remote: false`, which plugin 1.x needs said.
    // ARTIFACTS=off in the environment runs the local server with versions in git switched off, as a deployed Handroll has them.
    cloudflare({ configPath: '../wrangler.jsonc', persistState: { path: '../.wrangler/state' }, remoteBindings: false, config: { vars: { COMMIT, ...(dev && { SUPER_HOST: LOCAL, BASE_HOST: LOCAL, ...(ARTIFACTS && { ARTIFACTS }) }) } } }),
  ],
  server: { port: PORT, strictPort: true, allowedHosts: ['.localhost'] },
});
