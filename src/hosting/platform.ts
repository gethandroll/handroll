// Files the platform serves on every app origin. `pnpm build:client` writes client/dist first.
import clientJs from '../../client/client.js?raw';
import visitorJs from '../../client/visitor.js?raw';
import baseCss from '../../client/base.css?raw';
import uiJs from '../../client/dist/ui.js?raw';
import reportJs from '../../client/dist/report.js?raw';
import demoJs from '../../client/dist/demo.js?raw';
import swBody from '../../client/dist/sw.js?raw';
import { sha256Hex } from '../core/auth';
import { draftFiles, liveFiles } from '../core/apps';
import type { Demo } from '../examples';
import { LIBRARY_INDEX } from '../libraries';
import { deviceGuard } from './device-guard';
import { fileCsp } from './file-policy';
import { appCsp } from './policy';
import { PAGE_TAGS } from './serve';
import { ATTACHMENT_TYPES, DEVICES, type AppGrants, type AppShortcut, type Owner } from '../contract';

const JS = 'text/javascript; charset=utf-8';

// The files every app's service worker keeps in its precache.
const precached: Record<string, { body: string; type: string }> = {
  '/_handroll/client.js': { body: clientJs, type: JS },
  '/_handroll/base.css': { body: baseCss, type: 'text/css; charset=utf-8' },
  '/_handroll/ui.js': { body: uiJs, type: JS },
  '/_handroll/report.js': { body: reportJs, type: JS },
};

// The index of every served library (src/libraries.ts) is not precached: the worker asks for it when it keeps the
// libraries its app names, so a library added or withdrawn changes no app's worker.
const files: Record<string, { body: string; type: string }> = {
  ...precached,
  '/_handroll/libraries.json': { body: JSON.stringify(LIBRARY_INDEX), type: 'application/json; charset=utf-8' },
};

let hashes: Promise<Record<string, string>> | undefined;
const platformHashes = () =>
  (hashes ??= Promise.all(Object.entries(files).map(async ([path, f]) => [path, await sha256Hex(f.body)] as const)).then(Object.fromEntries));

export async function platformFile(path: string) {
  const file = files[path];
  return file && { content: file.body, content_type: file.type, blob: (await platformHashes())[path] };
}

/** The script of the page around a demo. Served there and nowhere else, so no app's service worker keeps it. */
export const demoScript = async () => ({ content: demoJs, content_type: JS, blob: await sha256Hex(demoJs) });

/**
 * The data client of a demo: the same file, after a store in the visitor's browser that answers its calls in place of the
 * server. The app's kinds and samples are in the text, so an open demo asks the server for nothing more. `page` is the
 * origin of the page that holds the app, the only one the store talks to.
 */
export async function demoClient({ name: slug, app, samples }: Demo, page: string) {
  const kinds = app.kinds
    .filter((k) => app.grants.records[k.name])
    .map(({ name, schema, search_fields }) => ({ name, schema, search_fields: search_fields ?? [], file_fields: [], access: app.grants.records[name] }));
  const you = { id: null, name: 'Visitor' };
  const me = { name: app.name, slug, accent: app.accent, actor: { type: 'visitor', name: you.name }, me: you, people: [{ ...you, left: false }], kinds };
  // In a function of its own, so its names never meet the client's.
  const content = `const fetch = (() => {\nconst APP = ${JSON.stringify({ me, samples, page })};\n${visitorJs}\nreturn fetch;\n})();\n${clientJs}`;
  return { content, content_type: JS, blob: await sha256Hex(content) };
}

/** A file that a browser opens as HTML, in either case of its ending, as its content type is decided. */
export const isPage = (path: string) => /\.html$/i.test(path);

/**
 * The service worker for an app's live version, or for its draft when `draft` is set: its files and the platform's, each
 * with its hash. Not `script.js`: it runs on the server and is never served. The service worker keeps a file with the
 * headers it came with, and code runs under the policy among them: a page's, or a script's own when it is started as a
 * worker. So their revisions have the policy's hash beside the file's, and a page's hash covers its guard script and
 * `PAGE_TAGS` too: when one changes, an installed app fetches them again, and code that stayed as it was is not held to the
 * old one. A page's revision ends with its device grants, a letter each or a dash, because
 * the page carries them in its `Permissions-Policy` and its guard script. `ATTACHMENT_TYPES` is given here rather than
 * bundled into the worker, because the bundle's minified names shift with any change to `src/contract.ts`. So the
 * bytes change only with what the app serves: its files, the platform's files, the policies, and the worker's own code.
 */
export async function serviceWorker(env: Env, app: { owner: Owner; id: string; grants: AppGrants }, draft = false) {
  const [hashes, page, script] = await Promise.all([
    platformHashes(),
    sha256Hex(PAGE_TAGS + appCsp('', []) + deviceGuard(app.grants)),
    sha256Hex(fileCsp('text/javascript')),
  ]);
  const devices = DEVICES.map((device) => (app.grants[device] ? device[0] : '-')).join('');
  const revision = (f: { path: string; blob: string }) =>
    isPage(f.path) ? `${f.blob}-${page}-${devices}` : /\.m?js$/.test(f.path) ? `${f.blob}-${script}` : f.blob;
  const manifest = [
    ...(await (draft ? draftFiles : liveFiles)(env, app.owner, app.id))
      .filter((f) => f.path !== 'script.js')
      .map((f) => ({ url: `/${f.path}`, revision: revision(f) })),
    ...Object.keys(precached).map((p) => ({ url: p, revision: hashes[p] })),
  ];
  return `const MANIFEST = ${JSON.stringify(manifest)};\nconst ATTACHMENT_TYPES = ${JSON.stringify(ATTACHMENT_TYPES)};\n${swBody}`;
}

export function webManifest(app: { name: string; accent: string; grants: { share_target: boolean }; shortcuts: AppShortcut[] }, origin: string) {
  const png = (src: string, size: number, purpose: string) => ({ src, sizes: `${size}x${size}`, type: 'image/png', purpose });
  return {
    id: '/',
    name: app.name,
    short_name: app.name,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone'],
    theme_color: app.accent,
    background_color: app.accent,
    icons: [
      png('/icon-192.png', 192, 'any'),
      png('/icon-512.png', 512, 'any'),
      png('/icon-maskable-192.png', 192, 'maskable'),
      png('/icon-maskable-512.png', 512, 'maskable'),
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
    // A launch from the home screen focuses the open window, where there is one.
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },
    // The app names itself, so /install can ask navigator.getInstalledRelatedApps() whether it is installed.
    related_applications: [{ platform: 'webapp', url: `${origin}/manifest.webmanifest` }],
    // A share is a multipart POST so that files can come with it. The app's service worker takes it; the server answers
    // one that no worker caught with a redirect.
    ...(app.grants.share_target && {
      share_target: {
        action: '/share',
        method: 'POST',
        enctype: 'multipart/form-data',
        params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: [...ATTACHMENT_TYPES] }] },
      },
    }),
    ...(app.shortcuts.length && {
      shortcuts: app.shortcuts.map((s) => ({ name: s.name, url: s.url, icons: [png('/icon-192.png', 192, 'any'), png('/icon-512.png', 512, 'any')] })),
    }),
  };
}
