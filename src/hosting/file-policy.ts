// The content security policy of each file of an app or a library. It imports nothing, so that a script can load it in
// plain Node, which finds no import that lacks its `.ts`.

// A file opened on its own is a document (an SVG runs its scripts; an image, a sound or a video gets the browser's
// viewer) and a script can be started as a worker. Neither inherits the page's policy, so each file carries one.
// - A script may reach this origin only, and frames no address (see `appCsp` in policy.ts). Started as a worker it may run WebAssembly, as the page may.
// - A raster image, a sound or a video may load itself into the browser's viewer, and nothing else. Without this
//   Chrome refuses to play a media file opened directly and strips the image viewer's styles.
// - The rest gets nothing: SVG, fonts, wasm, PDF, text and unknown bytes are data that a page loads under the page's
//   policy, and none of them needs to load anything itself.
export function fileCsp(contentType: string) {
  if (contentType.startsWith('text/javascript')) return "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; frame-src 'none'; object-src 'none'";
  if (contentType.startsWith('image/') && !contentType.startsWith('image/svg')) return "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";
  if (/^(audio|video)\//.test(contentType)) return "default-src 'none'; media-src 'self'";
  return "default-src 'none'";
}
