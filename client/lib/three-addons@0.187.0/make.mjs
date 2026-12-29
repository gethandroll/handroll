// Makes the two worker files from the installed three.js: each decoder's own glue, then the body of the worker function
// of three.js's loader, which the stock loaders join while the page runs and start from a `blob:` address.
//
// The Basis glue also builds functions from text, as `eval` does. A worker's policy refuses that, and the picture then
// never loads and nothing says so, so the two places that do it are replaced by closures that do the same.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';

/** The text on each side of `part`, which must be in `text` exactly once, so a new three.js cannot pass with an old edit. */
function around(text, part) {
  const sides = text.split(part);
  if (sides.length !== 2) throw new Error(`three-addons: found ${sides.length - 1} times, not once: ${part.slice(0, 80)}`);
  return sides;
}
const replaced = (text, part, by) => around(text, part).join(by);

// In `craftInvokerFunction`: a method or function of the decoder, called from JavaScript.
const INVOKER = [
  'let[args,invokerFnBody]=createJsInvoker(argTypes,isClassMethodFunc,returns,isAsync);args.push(invokerFnBody);var invokerFn=newFunc(Function,args)(...closureArgs);',
  `var invokerFn = function (...given) {
    if (given.length !== argCount - 2) throwBindingError("function " + humanName + " called with " + given.length + " arguments, expected " + (argCount - 2));
    var destructors = needsDestructorStack ? [] : null;
    var wired = given.map((arg, i) => argTypes[i + 2]["toWireType"](destructors, arg));
    if (isClassMethodFunc) wired.unshift(argTypes[1]["toWireType"](destructors, this));
    var rv = cppInvokerFunc(cppTargetFunc, ...wired);
    if (needsDestructorStack) runDestructors(destructors);
    else
      for (var i = isClassMethodFunc ? 1 : 2; i < argTypes.length; ++i)
        if (argTypes[i].destructorFunction !== null) argTypes[i].destructorFunction(wired[isClassMethodFunc ? i - 1 : i - 2]);
    if (returns) return argTypes[0]["fromWireType"](rv);
  };`,
];
// In `__emval_get_method_caller`: a JavaScript function, called from the decoder.
const CALLER = [
  'var invokerFunction=newFunc(Function,params)(...args);',
  `var invokerFunction = (obj, func, destructorsRef, at) => {
    var given = types.map((type) => {
      var value = type.readValueFromPointer(at);
      at += type["argPackAdvance"];
      return value;
    });
    var rv = kind === 1 ? new func(...given) : kind === 0 ? func.call(obj, ...given) : func.call(...given);
    if (!retType.isVoid) return emval_returnValue(retType, destructorsRef, rv);
  };`,
];

export default async function make(modules) {
  const jsm = join(modules, 'three/examples/jsm');
  const read = (path) => readFileSync(join(jsm, path), 'utf8');
  const minified = async (parts) => (await transform(parts.join('\n'), { minify: true, target: 'es2022', legalComments: 'none' })).code;

  // The loader does not export its worker function, the last thing in its file but the exports.
  const [, fromWorker] = around(read('loaders/DRACOLoader.js'), '\nfunction DRACOWorker() {\n');
  const [dracoWorker] = around(fromWorker, '\n}\n\nexport {');

  // The numbers of three.js's formats are worked out as the module runs, so it is loaded, and its function printed.
  const { KTX2Loader } = await import(pathToFileURL(join(jsm, 'loaders/KTX2Loader.js')).href);
  const constants = ['EngineFormat', 'EngineType', 'TranscoderFormat', 'BasisFormat'].map((name) => `let _${name} = ${JSON.stringify(KTX2Loader[name])};`);
  const basisWorker = KTX2Loader.BasisWorker.toString();
  const glue = replaced(replaced(read('libs/basis/basis_transcoder.js'), ...INVOKER), ...CALLER);

  return {
    'draco-worker.js': await minified([read('libs/draco/gltf/draco_wasm_wrapper.js'), dracoWorker]),
    'basis-worker.js': await minified([...constants, glue, basisWorker.slice(basisWorker.indexOf('{') + 1, basisWorker.lastIndexOf('}'))]),
  };
}
