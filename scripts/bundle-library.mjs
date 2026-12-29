// Makes the files of a served library from its packages in node_modules, for `pnpm build:libraries --lock`, which
// writes them once to client/lib/<id>/served/, to be committed. A build without the flag never loads this file. A
// library is a folder under client/lib named by its id, `<name>@<exact version>`:
//
//   library.json   { "package": "<key in package.json>", "copy": { "<file>": "<package>/<path>" },
//                    "needs": { "<package>": "<served id>" },
//                    "licences": { "<package with no licence file>": "<a file beside this one that holds its terms>" } }
//   index.js       what an app imports: the package's exports, with any setup the page's policy needs already done
//   make.mjs       optional: files made from the packages in another way. Its default export takes the path of
//                  node_modules and gives `{ "<file>": <text> }`
//
// `needs` leaves a package out of the bundle and imports it from the path its id is served at. A page's own import of
// that path is then the same module, so the page holds one copy of the package. A name in `licences` that is no package
// among the files is code that a package carries inside it: its terms are added at the end of LICENSES.txt.
//
// A library.json with no `package` makes a first-party module: `index.js` is the platform's own code and imports
// nothing, and its LICENSES.txt is client/LICENSE under the id's name and version. The folder holds no licence file,
// because a copy would name the holder inside client/.
//
// `index.js` is bundled to one ES module and each `copy` file is taken from its package as it is. LICENSES.txt holds
// the licence of every package in them. The packages are listed for packages.json: those in the files as `served`,
// and as `installed` the rest of the tree installed under them but the builds for one platform, so a reader sees what
// the files were made from.
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { firstPartyLicences, firstPartyProblem, licenceFiles, packageLists, packageOf, parseId, servedFileProblem } from './library-lock.mjs';

const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifestOf = (dir) => json(join(dir, 'package.json'));
/** A package as its own package.json names it, whatever name it was installed or imported under. */
const nameOf = (dir) => {
  const { name, version } = manifestOf(dir);
  return `${name}@${version}`;
};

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

/** The folder Node would load the package `name` from, for code in the folder `from`, or nothing when it is not installed. */
function resolvePackage(from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'node_modules', name, 'package.json'))) return realpathSync(join(dir, 'node_modules', name));
    if (dirname(dir) === dir) return undefined;
  }
}

/**
 * The name of every package installed under the packages in `dirs`, theirs included: each one's `dependencies`, and its
 * `optionalDependencies` that are installed, as Node resolves them from the package's real folder. A package whose
 * package.json has `os` or `cpu` is built for one platform and installed only there, so it is left out, and the list
 * is the same made on any machine.
 */
function treeOf(dirs) {
  const names = new Map();
  const visit = (dir) => {
    if (names.has(dir)) return;
    const manifest = manifestOf(dir);
    if ('os' in manifest || 'cpu' in manifest) return;
    names.set(dir, `${manifest.name}@${manifest.version}`);
    for (const name of Object.keys(manifest.dependencies ?? {})) {
      const found = resolvePackage(dir, name);
      if (!found) throw new Error(`${names.get(dir)} depends on ${name}, which is not installed`);
      visit(found);
    }
    for (const name of Object.keys(manifest.optionalDependencies ?? {})) {
      const found = resolvePackage(dir, name);
      if (found) visit(found);
    }
  };
  for (const dir of dirs) visit(realpathSync(dir));
  return [...names.values()];
}

/** One minified ES module from a file, with the folder of each package in it but those in `needs`, a package to its served id. */
async function bundle(root, entry, needs) {
  const served = {
    name: 'served',
    setup: ({ onResolve }) =>
      onResolve({ filter: /^[^./]/ }, ({ path }) => (needs[path] ? { path: `/_handroll/lib/${needs[path]}/index.js`, external: true } : undefined)),
  };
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
    plugins: [served],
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

/**
 * The files of the library `id` in the repository at `root`, in the order they are locked and listed, and its
 * packages.json. Stops when the library's package is not installed at the id's version, a package has no licence, or a
 * first-party module imports anything.
 */
export async function bundleLibrary(root, id) {
  const modules = join(root, 'node_modules');
  const dir = join(root, 'client/lib', id);
  const library = json(join(dir, 'library.json'));
  const parsed = parseId(id);
  if (library.package) {
    const installed = manifestOf(join(modules, library.package)).version;
    if (installed !== parsed?.version) throw new Error(`${id}: ${library.package} is installed at ${installed}`);
  } else if (!parsed) throw new Error(`"${id}" is not an id: name@1.2.3 or name@1.2.3-2`);

  const files = [];
  const licences = new Map();
  const packages = new Set();
  const put = (path, bytes) => {
    const problem = servedFileProblem(id, path);
    if (problem) throw new Error(problem);
    files.push({ path, bytes: Buffer.from(bytes) });
  };
  const given = (name) => library.licences?.[name] && join(dir, library.licences[name]);
  const serve = (from) => {
    packages.add(from);
    licences.set(...licenceOf(from, given(manifestOf(from).name)));
  };
  // The library's own package comes first in the licences, whatever order the bundle read its packages in.
  if (library.package) serve(join(modules, library.package));
  const { bytes, dirs, inputs } = await bundle(root, join(dir, 'index.js'), library.needs ?? {});
  put('index.js', bytes);
  if (!library.package) {
    const problem = firstPartyProblem(id, inputs);
    if (problem) throw new Error(problem);
    licences.set(parsed.name, firstPartyLicences(parsed, readFileSync(join(root, 'client/LICENSE'), 'utf8')));
  }
  for (const from of dirs) serve(from);
  for (const [path, from] of Object.entries(library.copy ?? {})) {
    put(path, readFileSync(join(modules, from)));
    serve(join(modules, packageOf(from)));
  }
  if (existsSync(join(dir, 'make.mjs'))) {
    const { default: make } = await import(pathToFileURL(join(dir, 'make.mjs')).href);
    for (const [path, text] of Object.entries(await make(modules))) put(path, text);
  }
  for (const [name, file] of Object.entries(library.licences ?? {}))
    if (!licences.has(name)) licences.set(name, `${name}, inside ${library.package}\n\n${readFileSync(join(dir, file), 'utf8').trim()}`);
  put('LICENSES.txt', Buffer.from(licencesText(licences)));
  return { files, packages: packageLists([...packages].map(nameOf), treeOf([...packages])) };
}
