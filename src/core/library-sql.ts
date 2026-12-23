/** The files of `f` that can name a library: the kinds the service worker reads (`SCANNED` in client/sw.js). Apart from src/core/libraries.ts, which imports what src/core/attention.ts is imported by. */
export const READ = "(f.path GLOB '*.html' OR f.path GLOB '*.js' OR f.path GLOB '*.mjs')";
