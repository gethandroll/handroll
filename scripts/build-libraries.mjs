// Makes the libraries every app may import from its own host, at /_handroll/lib/<id>/. A library is a folder under
// client/lib named by its id, `<name>@<exact version>`:
//
//   library.json   { "package": "<key in package.json>", "copy": { "<file>": "<package>/<path>" },
//                    "licences": { "<package with no licence file>": "<a file beside this one that holds its terms>" } }
//   index.js       what an app imports: the package's exports, with any setup the page's policy needs already done
//   lock.json      the sha-256 of every file served under the id
//
// A library.json with no `package` makes a first-party module: `index.js` is the platform's own code and imports
// nothing, and its LICENSES.txt is client/LICENSE under the id's name and version. The folder holds no licence file,
// because a copy would name the holder inside client/.
//
// `index.js` is bundled to one ES module and each `copy` file is taken from its package as it is. They are written to
// web/public/_handroll/lib/<id>/ with LICENSES.txt, the licence of every package in them, and the build serves them as
// static files, so none is in the Worker. `list.json` there gives every file's size, type and hash: the Worker
// answers only what it lists.
//
// The bytes under an id never change (scripts/library-lock.mjs), so the build stops when a file differs from its
// lock. `--lock` writes the lock of an id that has none.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { firstPartyLicences, firstPartyProblem, licenceFiles, lockProblems, parseId } from './library-lock.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');
const source = join(root, 'client/lib');
const out = join(root, 'web/public/_handroll/lib');

const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/gzip',
};
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** The package a path inside node_modules belongs to: `three/src/x.js` is `three`, `@scope/name/x.js` is `@scope/name`. */
const packageOf = (path) =>
  path
    .split('/')
    .slice(0, path.startsWith('@') ? 2 : 1)
    .join('/');
const manifestOf = (dir) => json(join(dir, 'package.json'));

/**
 * A package's name, and its name, version and licence text. A package with no licence file stops the build, unless
 * `given` is a file that holds its terms.
 */
function licenceOf(dir, given) {
  const { name, version } = manifestOf(dir);
  // A package that ships no licence file is served only with terms someone wrote down for it and named.
  if (given) return [name, `${name} ${version}\n\n${readFileSync(given, 'utf8').trim()}`];
  const texts = licenceFiles(name, readdirSync(dir)).map((file) => readFileSync(join(dir, file), 'utf8').trim());
  return [name, `${name} ${version}\n\n${texts.join('\n\n')}`];
}

/** The licences of several packages as one text file. */
const licencesText = (licences) => `${[...licences.values()].join(`\n\n${'-'.repeat(80)}\n\n`)}\n`;

/** One minified ES module from a file, with the folder of each package in it. */
async function bundle(entry) {
  const result = await build({
    entryPoints: [entry],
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
  // A module that a package's `browser` field switches off is listed as "(disabled):<path>": it is not a file, and
  // its package is in the list through its other modules.
  const dirs = Object.keys(result.metafile.inputs).flatMap((path) => {
    const at = path.lastIndexOf('node_modules/') + 'node_modules/'.length;
    return path.includes('node_modules/') && !path.startsWith('(disabled):') ? [join(root, path.slice(0, at), packageOf(path.slice(at)))] : [];
  });
  return { bytes: result.outputFiles[0].contents, dirs: [...new Set(dirs)], inputs: Object.keys(result.metafile.inputs) };
}

rmSync(out, { recursive: true, force: true });
const built = {};
const locks = {};
for (const { name: id } of readdirSync(source, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
  const dir = join(source, id);
  if (existsSync(join(dir, 'lock.json'))) locks[id] = json(join(dir, 'lock.json'));
  // A folder with only its lock is a withdrawn library: nothing of it is built.
  if (!existsSync(join(dir, 'library.json'))) continue;
  const library = json(join(dir, 'library.json'));
  const parsed = parseId(id);
  if (library.package) {
    const installed = manifestOf(join(modules, library.package)).version;
    if (installed !== parsed?.version) throw new Error(`${id}: ${library.package} is installed at ${installed}`);
  } else if (!parsed) throw new Error(`"${id}" is not an id: name@1.2.3 or name@1.2.3-2`);

  const files = (built[id] = []);
  const licences = new Map();
  const put = (path, bytes) => {
    if (!/^[\w.-]+$/.test(path) || !TYPES[extname(path)]) throw new Error(`${id}: "${path}" is not a file of a served type, directly in the library's folder`);
    mkdirSync(dirname(join(out, id, path)), { recursive: true });
    writeFileSync(join(out, id, path), bytes);
    files.push({ path, size: bytes.length, type: TYPES[extname(path)], sha256: createHash('sha256').update(bytes).digest('hex') });
  };
  const given = (name) => library.licences?.[name] && join(dir, library.licences[name]);
  // The library's own package comes first in the licences, whatever order the bundle read its packages in.
  if (library.package) licences.set(...licenceOf(join(modules, library.package)));
  const { bytes, dirs, inputs } = await bundle(join(dir, 'index.js'));
  put('index.js', bytes);
  if (!library.package) {
    const problem = firstPartyProblem(id, inputs);
    if (problem) throw new Error(problem);
    licences.set(parsed.name, firstPartyLicences(parsed, readFileSync(join(root, 'client/LICENSE'), 'utf8')));
  }
  for (const from of dirs) licences.set(...licenceOf(from, given(manifestOf(from).name)));
  for (const [path, from] of Object.entries(library.copy ?? {})) {
    put(path, readFileSync(join(modules, from)));
    licences.set(...licenceOf(join(modules, packageOf(from)), given(packageOf(from))));
  }
  put('LICENSES.txt', Buffer.from(licencesText(licences)));
}

const withdrawn = json(join(source, 'withdrawn.json'));
if (process.argv.includes('--lock'))
  for (const [id, files] of Object.entries(built)) {
    if (locks[id]) continue;
    locks[id] = Object.fromEntries(files.map((file) => [file.path, file.sha256]));
    writeFileSync(join(source, id, 'lock.json'), `${JSON.stringify(locks[id], null, 2)}\n`);
  }
const problems = lockProblems({ built, locks, withdrawn });
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
writeFileSync(join(out, 'list.json'), `${JSON.stringify(built, null, 2)}\n`);
