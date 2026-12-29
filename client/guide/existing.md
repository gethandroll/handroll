# Making an existing app on Handroll

The user has an app of their own already. **A finished game, or anything that is only pages, goes up nearly as it is.** An app with a server is made again from its code. Say what changes, that only people they invite can open it, and promise no time.

## A finished game, or only pages

Change only what fails here. Keep its loop, engine, version and pointer code: the `games` layer, starter and modules are for new games.

1. `create_app` with no `layers`, and `"kinds": []` for no records.
2. **Send what it loads and its licence**, its page as `index.html`. One dot file (`.gitattributes`) refuses the whole upload. No page script may be `script.js` at the root.
3. **Copy scripts, styles, fonts and sounds from other hosts into the app**, at the same versions, and load the copies. Google Fonts: the stylesheet, fetched with a browser's user agent, and each file it names.
4. **`data:` works for pictures only.** A sound, font or `fetch` of one gets nothing: make it a file.
5. **Move `onclick="…"`** to listeners, in markup a script writes too, and a `style="…"` of the page's own HTML to a class. For written markup with `style="…"`, if none of it holds what other people typed, put this first in the `<head>`; the note stays:

```html
<script>for (const k of ['innerHTML', 'outerHTML', 'insertAdjacentHTML']) {
const P = Element.prototype, d = Object.getOwnPropertyDescriptor(P, k), old = d.set ?? d.value;
const now = function (...a) {
  const e = this.parentNode ?? this;
  old.apply(this, a);
  for (const r of [e, this.content]) for (const x of r?.querySelectorAll('[style]') ?? []) x.style.cssText = x.getAttribute('style');
};
Object.defineProperty(P, k, d.set ? { set: now } : { value: now });
}</script>
```

6. **Saves** may stay in `localStorage`, on one device; old ones stay behind. To follow the player, use a `save` record, one a person in a shared app.
7. **Play it upright on a phone's screen**: all in view, quiet when hidden. If it only has keys or a mouse, add touch in plain listeners that do what its keys do.

## A game made in Godot

It needs a shell that reaches Handroll: git sends its files. Of the 7 points above, 3 and 4 do not come up.

1. **Export for Web without threads**, as `index.html`: Thread Support (Godot 4.3 or newer), Extensions Support and Progressive Web App off; in Godot 3, export type Regular. Use the Compatibility renderer. At most 50 MB in all.
2. **Pack each file over 25 MB, after every export.** Godot 4's `index.wasm` always is; Godot 3's is not. `gzip -9f index.wasm` leaves only `index.wasm.gz`, as small as it gets. Put this first in the `<head>` of `index.html`, with every packed file in `packed`:

```html
<script>{
const packed = ['index.wasm'], get = window.fetch;
window.fetch = async (file, init) => {
  const { href, pathname } = new URL(file.url ?? file, location.href);
  if (!packed.some((name) => pathname.endsWith('/' + name))) return get(file, init);
  const res = await get(href + '.gz', init);
  if (!res.ok) return res;
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': 'application/wasm' } });
};
}</script>
```

3. **`JavaScriptBridge.eval` is refused**; `JavaScriptBridge.get_interface` works.
4. **Play it in the preview past its first screen**, by touch.

### Unity 6

As for Godot, except:

1. **Set Compression Format to Disabled** in the Web player's Publishing Settings. A compressed build does not start here, and may not say so.
2. The large files are `.wasm` and `.data`, under `Build/`.
3. **"trying to suspend without WebAssembly.promising" at a touch** is a fault of Unity 6000.7.0f1 in Chrome. Put `<script>delete WebAssembly.promising;</script>` first in the `<head>`.

## An app with a server

1. **Read the code**; note a total to compare later.
2. **Check that it fits**: pages and saved data do, for the user and a few people they let in. Not a public website, nor a server that works long or answers programs. Say so.
3. **Turn its tables into kinds.** Keep its own ids and dates in fields: a record's `id` is a UUID, its `created` the time of the import.

| In the app | Here |
|---|---|
| Its server and database | `handroll.records`; the page does the rest |
| Sign-in and accounts | Remove them. `handroll.me()` says who is there |
| Requests to other sites | The script makes them, into a record the page reads |
| API keys | Never in a file you send: see `connectors` |
| Its service worker, manifest, icons | Remove them: the platform has its own |

## Build outside, send the result

Handroll runs no build. **With a shell that reaches Handroll**, build there and send the finished files by git. **Without one**, write the pages again as plain modules, even if you can run code: a bundle is too long for a call.

- **Leave `/_handroll/` out of the bundle**, or the client runs twice. Vite: `build: { assetsInlineLimit: 0, rollupOptions: { external: [/^\/_handroll\//] } }`: the 0 keeps small files out of `data:`. esbuild: `--bundle --format=esm '--external:/_handroll/*'`.
- **Send only the build's output**: no source, source maps or `.env`.

## Bring the entries

1. Read the database or an export; only the user can export a browser's.
2. **Before the first publish**, write them with `put_app_records`: at most 100 or 2 MB a call, each with its own `idempotency_key`, at most 120 records a minute. The script's `onRecord` does not run for these: then call `run_script` once.
3. Compare the totals. Pictures on the web: `import_pictures`. Others: as `git` says.

A preview opened before the import starts again with `records: 'copy'`: it copies the newest 2,000.
