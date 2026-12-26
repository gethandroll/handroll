# Libraries and browser features

For an app that needs more than HTML and the data client: a chart, a map, a scanner, sound, video, 3D, a model that runs on the phone. Read it before you promise one.

## How to choose

1. **The browser first.** CSS, SVG, `<dialog>`, `<input capture>`, Canvas 2D and `Intl` need no download.
2. **Then a library in the table.** It is written as its id, `name@version`, and the platform serves it: upload nothing. Import `/_handroll/lib/<id>/index.js`, as `import * as THREE from '/_handroll/lib/three@0.187.0/index.js'`. Rapier, Kaplay and Phaser are the default export: `import RAPIER from '/_handroll/lib/rapier3d@0.21.0/index.js'`. Each is tested in Chromium and WebKit. The phone stores the whole library when the app is installed, at the size stated. A newer version is no reason to touch an app that works.
3. **Any other library may work.** Try it in the preview first, and read the console for a refused `eval`, `blob:` worker or address. Bundle and minify it to one ES module, or take its own browser build, and upload that with its licence line kept. Say its version in the app's notes.

| For | Use (id, size) | Note |
|---|---|---|
| Charts | SVG by hand; `chart@4.6.3` (0.2 MB) | |
| Diagrams, drag and drop drawing | Konva (0.2 MB) | |
| Maps of your own shapes | `maplibre@6.21.0` (1.7 MB) | Stylesheet `/_handroll/lib/maplibre@6.21.0/maplibre.css`. Vector tiles from another site are blocked; picture tiles need an `<img>` |
| 2D games | none; `littlejs@1.31.4` (0.7 MB), `kaplay@3001.0.19` (0.2 MB), `phaser@4.3.0` (1.6 MB) | Phaser: `loader: { imageLoadType: 'HTMLImageElement' }` |
| Very many sprites | `pixi@8.23.0` (1.0 MB) | |
| 3D | `three@0.187.0` (0.7 MB); Babylon.js (1.6 MB) | No Draco models; pictures as separate files, not inside a `.glb` |
| 2D physics | `planck@1.4.3` (0.2 MB), matter-js (0.1 MB) | |
| 3D physics | `rapier3d@0.21.0` (4.3 MB); Rapier 2D (3.4 MB) | |
| Sound and music | `sound@1.0.0`; Howler (0.04 MB), Tone.js (0.2 MB) | |
| Read barcodes and QR codes | `zxing@3.1.8` (1.0 MB) | |
| Read the text in a picture | `tesseract@7.0.0` (14.8 MB) | `createWorker()` needs no paths |
| Show a PDF | `pdfjs@6.5.438` (1.7 MB) | |
| Make or cut video and audio | `mediabunny@1.66.5` (0.8 MB) | Uses WebCodecs: iOS 26 |
| SQL over a large file | SQLite (0.2 MB and 0.9 MB) | In memory: records are where data is kept |
| Solid shapes for 3D printing | Manifold (0.6 MB) | |

**Does not work:** anything that loads from a CDN. **Too large:** ONNX Runtime, MediaPipe and Transformers.js (15 MB or more before a model), ffmpeg, a stock Godot export (about 40 MB).

## What the page's policy refuses

Code and data come from the app's own files only.

| Refused | Instead |
|---|---|
| `eval`, `new Function` | A build without them. WebAssembly is allowed |
| A worker from a `blob:` URL | A worker from a file. `blob:` URLs work in `<img>`, `<audio>`, `<video>` and `fetch` |
| Any other site, except pictures over `https:` | Upload the file; live data comes from the script |
| `SharedArrayBuffer`, WebAssembly threads | The single-threaded build |

Limits: 25 MB a file, 50 MB a version. In a chat each file stays under what one `write_app_files` call carries (about 3 MB); only a shell that reaches Handroll sends more, by git.

## WebAssembly

- Use it when the code exists only there, or plain JavaScript measured too slow.
- **Only from a code sandbox that installs the tools.** Run `npm install typescript assemblyscript@=0.28.21` there first. Only if it succeeds, check your files there (`node --check`, `tsc`), compile AssemblyScript with `asc` and send the `.wasm` as `{ base64, sha256 }`. If it fails, or you have no sandbox, do not offer WebAssembly.
- Load it with `loadWasm('x.wasm', imports)` from `/_handroll/lib/wasm@1.0.0/index.js`.
- Run long work in a worker started from a file, so the page keeps answering.
- An iPhone closes a page that takes too much memory, without an error: keep one large module, free what you finish with, try it on the phone.

## WebGPU

**Draw with WebGL 2 or Canvas 2D. Add WebGPU only for what they cannot do:** tens of thousands of particles, simulations, image processing or a small model.

- It is in Chrome, and in Safari from iOS 26. Older iPhones, Firefox and many in-app browsers lack it. `navigator.gpu` can be there with no GPU behind it, so test the adapter: `const adapter = await navigator.gpu?.requestAdapter()`.
- **The app must work without it.** three's `WebGPURenderer` and PixiJS fall back to WebGL 2 by themselves. Compute shaders do not: give a simpler version, or say what the app needs before it is made.
- Ask for no more than `adapter.limits` allows and you use. On `device.lost`, make the device again.

## The phone's own features

Ask from a tap, at the moment it is needed, and keep working when the answer is no.

| Feature | Android (Chrome) | iPhone |
|---|---|---|
| Take a photo: `<input type="file" accept="image/*" capture>` | Yes | Yes |
| Live camera, microphone, `MediaRecorder` | Yes | Yes |
| Location, in the foreground | Yes | Yes |
| Tilt and shake | Yes | After `DeviceMotionEvent.requestPermission()` from a tap |
| Share out, keep the screen on, read text aloud | Yes | Yes |
| `BarcodeDetector` | Yes | No: `zxing@3.1.8` |
| Vibrate, lock the orientation | Yes | No |
| Full screen | Yes | No: an installed app already has no browser bars |
| Bluetooth, NFC, MIDI, USB | Mostly | No |
| AR and VR (WebXR) | Some | No |
| A folder on the device | No | No: `handroll.files`, or a download |

## Camera, microphone and location

An app may use each only if its `grants` hold `camera`, `microphone` or `location`, false unless given. The user approves them under a switch of their own. `microphone` covers speech recognition too.

| For | Ask with |
|---|---|
| Camera | `navigator.mediaDevices.getUserMedia({ video: true })` |
| Microphone | `navigator.mediaDevices.getUserMedia({ audio: true })` |
| Location | `navigator.geolocation.getCurrentPosition(ok, fail)` |

- Without the grant, `getUserMedia` rejects with `NotAllowedError` and a position call fails with error code 1. The message names the grant. The same errors come when the person says no, because the browser asks as well.
- On either error, show your own message ("Allow the camera to scan") and keep the rest of the app working.
- The Handroll iPhone app does not have these yet.
- Safari and Firefox ignore the header that holds a grant back, so a guard script refuses instead; a frame the page makes escapes it. A window the page opens, a `blob:` page in its own tab and a page written into the offline cache escape everywhere. These are limits, not a licence.
- Removing a grant does not take back the browser's permission: once allowed, it may not ask again. Tell the person to clear it in the browser's settings.

Only the photo input is sure everywhere: try the rest on the user's phone first. Keep what they make with `handroll.files`, not in browser storage.
