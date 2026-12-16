// Makes the files an example keeps out of the repository: a library's bundle, with any WebAssembly inside it. An example
// names them in its `vendor.json`, by their path in the app. Each is one ES module of a package's exports:
//
//   { "vendor/three.js": { "bundle": "three" } }
//
// They are written to web/public/_examples/<example>/, which the build serves as static files, so they are never in the
// Worker. `list.json` there gives each file's size and hash: the Worker checks them when it adds the example. Each
// example that has any also gets `vendor/LICENSES.txt`, the licence of every package in them.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');
const out = join(root, 'web/public/_examples');

const packageOf = (path) =>
  path
    .split('/')
    .slice(0, path.startsWith('@') ? 2 : 1)
    .join('/');
const manifestOf = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));

function licenceOf(dir) {
  const { name, version } = manifestOf(dir);
  const texts = readdirSync(dir)
    .filter((file) => /^(licen[cs]e|copying|notice)/i.test(file))
    .sort()
    .map((file) => readFileSync(join(dir, file), 'utf8').trim());
  if (!texts.length) throw new Error(`${name} has no licence file`);
  return [name, `${name} ${version}\n\n${texts.join('\n\n')}`];
}

async function bundle(name) {
  const result = await build({
    stdin: { contents: `export * from ${JSON.stringify(name)};`, resolveDir: root },
    absWorkingDir: root,
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'warning',
    metafile: true,
    write: false,
  });
  // Every package esbuild read is in the bundle, so each one's licence goes with it.
  const dirs = Object.keys(result.metafile.inputs).flatMap((path) => {
    const at = path.lastIndexOf('node_modules/') + 'node_modules/'.length;
    return path.includes('node_modules/') ? [join(root, path.slice(0, at), packageOf(path.slice(at)))] : [];
  });
  return { bytes: result.outputFiles[0].contents, dirs: [...new Set(dirs)] };
}

rmSync(out, { recursive: true, force: true });
const list = {};
for (const { name: example } of readdirSync(join(root, 'examples'), { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
  const source = join(root, 'examples', example, 'vendor.json');
  if (!existsSync(source)) continue;
  const files = (list[example] = []);
  const licences = new Map();
  const put = (path, bytes, from) => {
    if (!/^vendor\/[\w.-]+$/.test(path)) throw new Error(`${example}: "${path}" is not a file directly under vendor/`);
    mkdirSync(dirname(join(out, example, path)), { recursive: true });
    writeFileSync(join(out, example, path), bytes);
    files.push({ path, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), from });
  };
  for (const [path, entry] of Object.entries(JSON.parse(readFileSync(source, 'utf8')))) {
    const { bytes, dirs } = await bundle(entry.bundle);
    put(path, bytes, `${entry.bundle}, bundled from ${packageOf(entry.bundle)}@${manifestOf(join(modules, packageOf(entry.bundle))).version}`);
    for (const dir of dirs) licences.set(...licenceOf(dir));
  }
  put('vendor/LICENSES.txt', Buffer.from(`${[...licences.values()].join(`\n\n${'-'.repeat(80)}\n\n`)}\n`), 'the licences of the packages above');
}
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'list.json'), `${JSON.stringify(list, null, 2)}\n`);
