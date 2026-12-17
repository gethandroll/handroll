// tesseract.js with its worker, its core and its English data taken from the files served beside this one instead of
// from a CDN. `workerBlobURL: false` starts the worker from its file, because an app's page refuses a `blob:` worker.
import { createWorker as createPackageWorker } from 'tesseract.js';

const here = (file) => new URL(file, import.meta.url).href;

export const createWorker = (langs = 'eng', oem, options) =>
  createPackageWorker(langs, oem, {
    workerPath: here('./worker.min.js'),
    corePath: here('.'),
    langPath: here('.'),
    workerBlobURL: false,
    ...options,
  });

export * from 'tesseract.js';
