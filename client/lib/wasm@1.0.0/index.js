// Loads an app's own `.wasm` file, served beside its pages, and gives back its exports.
//
// The page's policy must allow 'wasm-unsafe-eval' for a module to compile; an app's pages have it.

const MAGIC = [0x00, 0x61, 0x73, 0x6d];
const PAGE = 65536;

/**
 * Fetches a WebAssembly module and instantiates it.
 *
 * `path` is resolved against the page's base URL and is the name an error gives. The module is compiled while it
 * downloads. A server that sends the file with a type other than `application/wasm` makes that fail with a
 * `TypeError`, so the bytes are read instead and compiled from memory: the file loads either way.
 *
 * The memory mark covers the module's exported `memory`, which only grows. The warning is given once, by
 * `memoryMB()`: at load when the module starts over the mark, and later on the first call after it grows past.
 * A module with no exported memory reports 0.
 *
 * @param {string} path Where the file is, such as `./engine.wasm`.
 * @param {WebAssembly.Imports} [imports] What the module imports.
 * @param {{ warnAtMB?: number }} [options] `warnAtMB`: the size of memory, in MB, past which to warn. Default 512.
 * @returns {Promise<{
 *   instance: WebAssembly.Instance,
 *   module: WebAssembly.Module,
 *   exports: WebAssembly.Exports,
 *   memoryMB: () => number,
 * }>}
 * @throws {Error} `<path>: <status>` when the file cannot be fetched, `<path>: not WebAssembly` when its bytes are not a module.
 */
export async function loadWasm(path, imports = {}, { warnAtMB = 512 } = {}) {
  const response = await fetch(new URL(path, document.baseURI));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);

  let result;
  try {
    // A clone, because a failed streaming compile may have used up the body the fallback needs.
    result = await WebAssembly.instantiateStreaming(response.clone(), imports);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    const bytes = await response.arrayBuffer();
    // A page answered in the file's place (a host's fallback, an error screen) is the usual cause of a bad file.
    if (!MAGIC.every((byte, i) => new Uint8Array(bytes)[i] === byte)) throw new Error(`${path}: not WebAssembly`);
    result = await WebAssembly.instantiate(bytes, imports);
  }

  const { instance, module } = result;
  const exports = instance.exports;
  let warned = false;
  /** The size of the module's exported memory, in MB. */
  const memoryMB = () => {
    const memory = exports.memory;
    const mb = memory instanceof WebAssembly.Memory ? memory.buffer.byteLength / (PAGE * 16) : 0;
    if (mb > warnAtMB && !warned) {
      warned = true;
      console.warn(`${path}: memory is ${mb.toFixed(1)} MB, past ${warnAtMB} MB`);
    }
    return mb;
  };
  memoryMB();
  return { instance, module, exports, memoryMB };
}
