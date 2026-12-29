// three.js's loaders for compressed models and pictures, its glow, orbit controls, cascaded shadows and room light, over
// the served three.js of the same version. The stock Draco and KTX2 loaders start a worker from a `blob:` address, which
// an app's page refuses, so these start one from the files served beside this one (make.mjs makes them).
import { FileLoader } from 'three';
import { DRACOLoader as StockDRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader as StockGLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader as StockKTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const here = (file) => new URL(file, import.meta.url).href;

/**
 * The bytes of a decoder's `.wasm`, once its worker's file has answered too: a worker whose file is missing would leave
 * every load waiting, with no error.
 */
async function decoder(manager, worker, wasm) {
  const get = (file) => new FileLoader(manager).setResponseType('arraybuffer').loadAsync(here(file));
  return (await Promise.all([get(wasm), get(worker)]))[0];
}

export class DRACOLoader extends StockDRACOLoader {
  _initDecoder() {
    this.decoderPending ??= decoder(this.manager, 'draco-worker.js', 'draco_decoder.wasm').then(
      (wasmBinary) => {
        this.decoderConfig.wasmBinary = wasmBinary;
        this.workerSourceURL = here('draco-worker.js');
      },
      (error) => {
        this.decoderPending = null; // the next model tries again
        throw error;
      },
    );
    return this.decoderPending;
  }
}

export class KTX2Loader extends StockKTX2Loader {
  init() {
    this.transcoderPending ??= decoder(this.manager, 'basis-worker.js', 'basis_transcoder.wasm').then(
      (binary) => {
        this.transcoderBinary = binary;
        this.workerPool.setWorkerCreator(() => {
          const worker = new Worker(here('basis-worker.js'));
          const transcoderBinary = binary.slice(0);
          worker.postMessage({ type: 'init', config: this.workerConfig, transcoderBinary }, [transcoderBinary]);
          return worker;
        });
      },
      (error) => {
        this.transcoderPending = null; // the next picture tries again
        throw error;
      },
    );
    return this.transcoderPending;
  }
}

let draco; // one for the page, so its workers are shared

/** Reads Draco and Meshopt models as it is. KTX2 pictures need the app's renderer: `.setKTX2Loader(new KTX2Loader().detectSupport(renderer))`. */
export class GLTFLoader extends StockGLTFLoader {
  constructor(manager) {
    super(manager);
    draco ??= new DRACOLoader();
    this.setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco);
  }
}

export { MeshoptDecoder };
export { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export { CSM } from 'three/addons/csm/CSM.js';
export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
export { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
export { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
export { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
