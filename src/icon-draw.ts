import { initWasm, Resvg } from '@resvg/resvg-wasm';
import wasm from '@resvg/resvg-wasm/index_bg.wasm';
import { framed, type IconVariant } from './icon-frame';

// PNG copies of an app's SVG icon, for the places that take no SVG: the install prompt, Android's maskable icon,
// iOS's home screen and Android's notification badge. The wasm is 2.5 MB, so src/icon-png.ts imports this module only
// when it has no rendered copy, and it starts once per isolate.
// No fonts are loaded: an icon's <text> draws nothing. The rest of the icon still renders.

let ready: Promise<void> | undefined;

/** The PNG of one variant at `size` pixels square. */
export async function renderIcon(icon: string, accent: string, variant: IconVariant, size: number) {
  ready ??= initWasm(wasm);
  await ready;
  // Both objects hold wasm memory, which the isolate keeps until they are freed.
  const resvg = new Resvg(framed(icon, accent, variant), { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false } });
  const image = resvg.render();
  try {
    return new Uint8Array(image.asPng()); // typed with an ArrayBuffer, which a Response body needs
  } finally {
    image.free();
    resvg.free();
  }
}
