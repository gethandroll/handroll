# Libraries and browser features

For an app that needs more than HTML and the data client: a chart, a map, a scanner, sound, video, 3D, a model that runs on the phone. Read it before you promise one.

## How to choose

1. **The browser first.** CSS, SVG, `<dialog>`, `<input capture>`, Canvas 2D and `Intl` need no download.
2. **Then a library in the table.** `Name@version` is supported: a browser test runs that library at that version on an app page's policy, in Chromium and in WebKit.
3. **Any other library may work**, including a name in the table with no version. Try it in the preview before you build on it, and read the console for a refused `eval`, `blob:` worker or address.

Bundle and minify it to one ES module, or take the library's own browser build, and upload that with its licence line kept. Pin the version and say it in the app's notes. Every file is stored on the phone when the app is installed, so each one must earn its size.

| For | Use (version, minified size) | Set up |
|---|---|---|
| Charts | SVG by hand; Chart.js@4.6 (0.2 MB) | |
| Diagrams, drag and drop drawing | Konva (0.2 MB) | |
| Maps of your own shapes | MapLibre@6 (1.1 MB and its worker) | `setWorkerUrl` to your copy of the worker. Vector tiles from another site are blocked; picture tiles need an `<img>` |
| 2D games | none; LittleJS@1.31 (0.4 MB), Kaplay@3001 (0.2 MB), Phaser@4.2.1 (1.6 MB) | Phaser: `loader: { imageLoadType: 'HTMLImageElement' }` |
| Very many sprites | PixiJS@8 (0.6 MB) | import `pixi.js/unsafe-eval` first; `Assets.setPreferences({ preferWorkers: false })` |
| 3D | three.js@0.187 (0.7 MB); Babylon.js (1.6 MB) | No Draco models; pictures as separate files, not inside a `.glb` |
| 2D physics | planck@1.4 (0.2 MB), matter-js (0.1 MB) | |
| 3D physics | Rapier@0.21 `-compat` (4.3 MB; 2D 3.4) | by git |
| Sound and music | Web Audio; Howler (0.04 MB), Tone.js (0.2 MB) | |
| Read barcodes and QR codes | zxing-wasm@3 (1 MB) | `locateFile` to your `.wasm` |
| Read the text in a picture | tesseract.js@7 (0.1 MB; a core of 4 MB; 3 MB of English data) | `workerPath`, `corePath` (the folder), `langPath` to your copies; `workerBlobURL: false` |
| Show a PDF | pdf.js@6 (0.4 MB and a 1.3 MB worker) | `workerSrc` to your copy |
| Make or cut video and audio | Mediabunny@1.66 (0.2 MB) | Uses WebCodecs: iOS 26 |
| SQL over a large file | SQLite (0.2 MB and 0.9 MB) | In memory: records are where data is kept |
| Solid shapes for 3D printing | Manifold (0.6 MB) | |

**Does not work as it comes:** PixiJS without its module, and anything that loads from a CDN. **Too large:** ONNX Runtime, MediaPipe and Transformers.js (15 MB or more before a model), ffmpeg, a stock Godot export (about 40 MB).

## What the page's policy refuses

Code and data come from the app's own files only.

| Refused | Instead |
|---|---|
| `eval`, `new Function` | A build without them. WebAssembly is allowed |
| A worker from a `blob:` URL | A worker from a file. `blob:` URLs work in `<img>`, `<audio>`, `<video>` and `fetch` |
| Any other site, except pictures over `https:` | Upload the file; live data comes from the script |
| `SharedArrayBuffer`, WebAssembly threads | The single-threaded build |

Limits: 25 MB a file, 50 MB a version. One `write_app_files` call carries about 3 MB of binary; send a larger file by git (part `git`).

## WebAssembly

- Use it when the code you need exists only there, or when you measured plain JavaScript and it was too slow.
- Upload the `.wasm` as a file and load it with `WebAssembly.instantiateStreaming(fetch('x.wasm'), imports)` or the library's `locateFile`.
- Run long work in a worker started from a file, so the page keeps answering.
- An iPhone closes a page that takes too much memory, without an error. Keep one large module, free what you finish with, and try it on the user's phone.

## WebGPU

**Draw with WebGL 2 or Canvas 2D. Add WebGPU only for what they cannot do:** tens of thousands of particles, simulations, image processing or a small model on the GPU.

- It is in Chrome, and in Safari from iOS 26. Older iPhones, Firefox and many in-app browsers lack it. `navigator.gpu` can be there with no GPU behind it, so test the adapter: `const adapter = await navigator.gpu?.requestAdapter()`.
- **The app must work without it.** three's `WebGPURenderer` and PixiJS fall back to WebGL 2 by themselves, and did on the simulator. Compute shaders do not: give a simpler version, or say what the app needs before it is made.
- Read `adapter.limits` and ask for no more than you use. On `device.lost`, make the device and its resources again.
- Look at both paths. Force the fallback with `new WebGPURenderer({ forceWebGL: true })`.

## The phone's own features

Ask from a tap, at the moment it is needed, and keep working when the answer is no.

| Feature | Android (Chrome) | iPhone |
|---|---|---|
| Take a photo: `<input type="file" accept="image/*" capture>` | Yes | Yes |
| Live camera, microphone, `MediaRecorder` | Yes | Yes |
| Location, in the foreground | Yes | Yes |
| Tilt and shake | Yes | After `DeviceMotionEvent.requestPermission()` from a tap |
| Share out, keep the screen on, read text aloud | Yes | Yes |
| `BarcodeDetector` | Yes | No: zxing-wasm |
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
- On either error, show your own plain message ("Allow the camera to scan") and keep the rest of the app working.
- The Handroll iPhone app does not have these yet.
- Safari and Firefox ignore the header that holds a grant back, so a guard script on the page refuses instead. A frame the page makes escapes it in both. A window the page opens, a `blob:` page in its own tab and a page written into the offline cache escape in every browser. These are limits, not a licence.
- Removing a grant does not take back the browser's permission: once allowed, it may not ask again. Tell the person to clear it in the browser's settings.

Only the photo input is sure to work everywhere; try the rest on the user's own phone before you build on them. Keep what they make with `handroll.files`, not in browser storage.
