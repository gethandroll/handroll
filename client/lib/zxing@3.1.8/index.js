// The zxing-wasm reader, with its WebAssembly taken from the file served beside this one instead of from a CDN.
import { prepareZXingModule } from 'zxing-wasm/reader';

prepareZXingModule({
  overrides: {
    locateFile: (path, prefix) => (path.endsWith('.wasm') ? new URL('./zxing_reader.wasm', import.meta.url).href : prefix + path),
  },
});

export * from 'zxing-wasm/reader';
