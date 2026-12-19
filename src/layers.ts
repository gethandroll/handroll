// The layers an app can be built on: each a folder `client/layers/<name>@<version>/` holding `layer.json` (its name,
// version, a sentence on what it is for, the platform modules it brings and the names of its checks), `guide.md` (the
// guide for that layer alone), `checks.js` (the checks the platform's browser runs) and `starter/` (the files a new
// app's first draft holds). An app is pinned to the version it was made with, and `layer.json` and `checks.js` never
// change under a version: the layer's `lock.json` holds their sha-256.
//
// Read with import.meta.glob, which only a Vite build has. So src/core never imports this file (the Playwright suites
// load core in plain Node): the entry points resolve layers here and hand core the pins, the starter and the checks.
import { CoreError, type Check, type LayerPin } from './contract';
import { LIBRARY_INDEX } from './libraries';

export interface Layer {
  id: string;
  name: string;
  version: string;
  about: string;
  modules: string[];
  /** By name. Empty for a layer with no `checks.js`. */
  checks: Record<string, Check>;
  guide: string;
  /** Path under `starter/` to text. Empty for a layer with no starter. */
  starter: Record<string, string>;
}

interface LayerJson {
  name: string;
  version: string;
  about: string;
  modules: string[];
  checks: string[];
}

const ROOT = '../client/layers/';
const jsons = import.meta.glob('../client/layers/*/layer.json', {
  import: 'default',
  eager: true,
}) as Record<string, LayerJson>;
const guides = import.meta.glob('../client/layers/*/guide.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const starters = import.meta.glob('../client/layers/*/starter/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const checkFiles = import.meta.glob('../client/layers/*/checks.js', {
  import: 'default',
  eager: true,
}) as Record<string, Record<string, Check>>;

const NAME = /^[a-z][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;

/**
 * Every layer of `files`, by id, checked: a folder's name is its `layer.json`'s `name@version`, and every module it
 * names is a served library. Exported for its test; `LAYERS` is this over the folders the build holds.
 */
export function readLayers(
  files: {
    jsons: Record<string, LayerJson>;
    guides: Record<string, string>;
    starters: Record<string, string>;
    checks: Record<string, Record<string, Check>>;
  },
  served: Record<string, unknown> = LIBRARY_INDEX,
): Record<string, Layer> {
  const folder = (path: string) => path.slice(ROOT.length).split('/')[0];
  const layers: Record<string, Layer> = {};
  for (const [path, json] of Object.entries(files.jsons)) {
    const id = folder(path);
    if (!NAME.test(json.name) || !VERSION.test(json.version) || id !== `${json.name}@${json.version}`)
      throw new Error(`client/layers/${id}: its layer.json says ${json.name}@${json.version}; a folder is named <name>@<x.y.z> as its layer.json says`);
    for (const module of json.modules) if (!(module in served)) throw new Error(`client/layers/${id}: ${module} is not a served library`);
    const starter: Record<string, string> = {};
    for (const [file, text] of Object.entries(files.starters)) {
      const [owner, , ...rest] = file.slice(ROOT.length).split('/');
      if (owner === id) starter[rest.join('/')] = text;
    }
    layers[id] = {
      id,
      name: json.name,
      version: json.version,
      about: json.about,
      modules: [...json.modules],
      checks: files.checks[`${ROOT}${id}/checks.js`] ?? {},
      guide: files.guides[`${ROOT}${id}/guide.md`] ?? '',
      starter,
    };
  }
  return layers;
}

export const LAYERS = readLayers({
  jsons,
  guides,
  starters,
  checks: checkFiles,
});

const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

/** The layer of an id such as `games@1.0.0`, or undefined. */
export const layerById = (id: string, layers = LAYERS): Layer | undefined => (Object.hasOwn(layers, id) ? layers[id] : undefined);

/** The newest version of a layer by name, or undefined. */
export function newestLayer(name: string, layers = LAYERS): Layer | undefined {
  let best: Layer | undefined;
  for (const layer of Object.values(layers)) if (layer.name === name && (!best || newer(layer.version, best.version))) best = layer;
  return best;
}

/** The names of the layers there are, sorted. */
export const layerNames = (layers = LAYERS) => [...new Set(Object.values(layers).map((layer) => layer.name))].sort();

/** A layer by name (its newest version) or by id. */
export const layerOf = (ref: string, layers = LAYERS) => (ref.includes('@') ? layerById(ref, layers) : newestLayer(ref, layers));

const invalid = (message: string) => new CoreError(422, 'invalid', message, { field: 'layers' });

/**
 * Names to pins, each at its newest version, and the first layer's starter, if it has one. Refuses an unknown name,
 * naming the layers there are, and a name given twice.
 */
export function resolveLayers(names: string[], layers = LAYERS): { layers: LayerPin[]; starter?: Record<string, string> } {
  const pins: LayerPin[] = [];
  let starter: Record<string, string> | undefined;
  for (const name of names) {
    if (pins.some((pin) => pin.name === name)) throw invalid(`The layer "${name}" is named twice`);
    const layer = newestLayer(name, layers);
    if (!layer) throw invalid(`There is no layer "${name}". The layers are: ${layerNames(layers).join(', ') || 'none'}`);
    pins.push({ name: layer.name, version: layer.version });
    if (!starter && Object.keys(layer.starter).length) starter = { ...layer.starter };
  }
  return { layers: pins, ...(starter && { starter }) };
}

/** The checks of an app's pins, for `run_preview`: each with its layer's id and its name. */
export const checksOf = (pins: LayerPin[], layers = LAYERS) =>
  pins.flatMap((pin) => {
    const layer = layerById(`${pin.name}@${pin.version}`, layers);
    return layer
      ? Object.entries(layer.checks).map(([name, check]) => ({
          layer: layer.id,
          name,
          check,
        }))
      : [];
  });
