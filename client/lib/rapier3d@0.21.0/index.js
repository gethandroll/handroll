// Rapier with its WebAssembly already started: the module is ready when the import settles.
import RAPIER from '@dimforge/rapier3d-compat';

await RAPIER.init();

export default RAPIER;
export * from '@dimforge/rapier3d-compat';
