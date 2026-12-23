// Makes the libraries every app may import from its own host, at /_handroll/lib/<id>/. A library is a folder under
// client/lib named by its id, `<name>@<exact version>`:
//
//   served/        every file served under the id, LICENSES.txt included, committed once and never changed
//   lock.json      the sha-256 of each of those files
//   packages.json  the packages the files were made from, and the rest of the tree installed under them
//   library.json   and index.js: what scripts/bundle-library.mjs makes the files from
//
// A folder that holds only its lock.json is a withdrawn id's, named in client/lib/withdrawn.json with what replaces it.
//
// The build copies each `served/` as it is to web/public/_handroll/lib/<id>/, and the site serves them as static
// files, so none is in the Worker. `list.json` there gives every file's size, type and hash: the Worker answers only
// what it lists. It reads client/lib alone and loads no package, so an update or removal in node_modules cannot change
// or stop it. It stops when a file differs from its lock (scripts/library-lock.mjs).
//
// `--lock` first makes, from its packages, each library that lacks `served/`, `lock.json` or `packages.json`, and
// writes what it lacks. A lock is never written again: when the files made differ from an id's lock, nothing is
// written for that id.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockProblems, servedFileProblem, typeOf } from './library-lock.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'client/lib');
const out = join(root, 'web/public/_handroll/lib');

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const describe = (path, bytes) => ({ path, size: bytes.length, type: typeOf(path), sha256: sha256(bytes) });
const folders = readdirSync(source, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

let refused = false;
if (process.argv.includes('--lock')) {
  const { bundleLibrary } = await import('./bundle-library.mjs');
  for (const id of folders) {
    const dir = join(source, id);
    const has = (name) => existsSync(join(dir, name));
    // A withdrawn id has no library.json, and nothing is made for it.
    if (!has('library.json') || (has('served') && has('lock.json') && has('packages.json'))) continue;
    const { files, packages } = await bundleLibrary(root, id);
    const lock = has('lock.json') && json(join(dir, 'lock.json'));
    if (lock) {
      const served = { [id]: files.map((file) => describe(file.path, file.bytes)) };
      const problems = lockProblems({ folders: [id], served, locks: { [id]: lock }, withdrawn: {} });
      if (problems.length) {
        console.error(`${id}: the files made from its packages are not what its lock.json says, so nothing is written for it.\n${problems.join('\n')}`);
        refused = true;
        continue;
      }
    }
    const wrote = [];
    if (!has('served')) {
      mkdirSync(join(dir, 'served'));
      for (const file of files) writeFileSync(join(dir, 'served', file.path), file.bytes);
      wrote.push('served/');
    }
    if (!lock) {
      writeJson(join(dir, 'lock.json'), Object.fromEntries(files.map((file) => [file.path, sha256(file.bytes)])));
      wrote.push('lock.json');
    }
    if (!has('packages.json')) {
      writeJson(join(dir, 'packages.json'), packages);
      wrote.push('packages.json');
    }
    console.log(`${id}: wrote ${wrote.join(', ')}`);
  }
}

rmSync(out, { recursive: true, force: true });
const served = {};
const locks = {};
const problems = [];
for (const id of folders) {
  const dir = join(source, id);
  if (existsSync(join(dir, 'lock.json'))) locks[id] = json(join(dir, 'lock.json'));
  if (!existsSync(join(dir, 'served'))) continue;
  // The files are listed in their lock's order, the order they were made in; one the lock lacks stops the build below.
  const order = Object.keys(locks[id] ?? {});
  const rank = (name) => (order.includes(name) ? order.indexOf(name) : order.length);
  const names = readdirSync(join(dir, 'served'), { withFileTypes: true })
    .map((entry) => (entry.isFile() ? entry.name : `${entry.name}/`))
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
  served[id] = [];
  for (const name of names) {
    const problem = servedFileProblem(id, name);
    if (problem) {
      problems.push(problem);
      continue;
    }
    const bytes = readFileSync(join(dir, 'served', name));
    mkdirSync(join(out, id), { recursive: true });
    writeFileSync(join(out, id, name), bytes);
    served[id].push(describe(name, bytes));
  }
}

problems.push(...lockProblems({ folders, served, locks, withdrawn: json(join(source, 'withdrawn.json')) }));
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
writeJson(join(out, 'list.json'), served);
if (refused) process.exit(1);
