// Builds the platform files that need bundling into client/dist, which the Worker imports as text.
// client.js, visitor.js and base.css are served as written; ui.js and sw.js bundle npm packages, and report.js and demo.js
// their own parts, the tab among them (report/tab.js).
import { build } from 'esbuild';

const COMPONENTS = ['dialog', 'menu', 'combobox', 'tabs', 'field', 'input', 'toast'];
const common = { bundle: true, minify: true, target: 'es2022', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } };

const [, , , worker] = await Promise.all([
  build({
    ...common,
    format: 'esm',
    stdin: {
      contents: COMPONENTS.map((c) => `import "@ui-sdk/web/${c}";`).join('\n') + '\nexport { toast, createToaster } from "@ui-sdk/web/toast";',
      resolveDir: '.',
    },
    outfile: 'client/dist/ui.js',
  }),
  build({ ...common, format: 'esm', entryPoints: ['client/report/index.js'], outfile: 'client/dist/report.js' }),
  build({ ...common, format: 'esm', entryPoints: ['client/demo.js'], outfile: 'client/dist/demo.js' }),
  // The Worker prepends `const MANIFEST = [...]` per app, so the bundle must not be a module.
  build({ ...common, format: 'iife', entryPoints: ['client/sw.js'], outfile: 'client/dist/sw.js', metafile: true }),
]);

// Every app's worker is these bytes, so a release that changes them shows every installed app an update. A module from
// src/ changes in most releases, and even code of it the bundle leaves out shifts the minified names: the Worker gives
// the worker what it needs from there instead (src/hosting/platform.ts).
const fromSrc = Object.keys(worker.metafile.inputs).filter((path) => path.startsWith('src/'));
if (fromSrc.length) throw new Error(`client/sw.js may not import from src/: ${fromSrc.join(', ')}`);
