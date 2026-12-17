// The build without `eval` must come first: it replaces the shader and uniform code that PixiJS generates at run time,
// which an app page's policy forbids.
import 'pixi.js/unsafe-eval';
import { Assets } from 'pixi.js';

// A worker made from a `blob:` URL is not allowed either, so a picture is decoded on the main thread.
Assets.setPreferences({ preferWorkers: false });

export * from 'pixi.js';
