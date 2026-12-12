# Expo apps

Choose Expo when the user's app already is an Expo project, or when the same code should also build for iOS and Android. For anything else, plain files are faster to write and to change. An Expo app is the one kind built before upload: build it with your own toolchain, on your own machine, and upload what the build writes.

- **Export one page.** Set `"web": { "output": "single" }` in `app.json`, then `npx expo export --platform web`. `static` output writes React Native Web's styles into `style="…"` attributes, which the content security policy blocks and the app never puts back, so its layout falls apart. `server` output needs a server of its own.
- **Push `dist/` with git.** An export is many files and its bundles are large, so send it with git (read Working with git first). Keep the Expo project outside the clone, export, copy `dist/` over the clone, then commit, push and `git_sync`:

  ```sh
  rsync -a --delete --exclude '.*' --exclude _headers --exclude script.js dist/ <clone>/
  ```

  `--exclude script.js` keeps `--delete` from removing the app's script, which the export does not hold.

- **Leave out** what an app cannot hold or the platform answers itself: dot paths (`_expo/.routes.json`; the `--exclude '.*'` above also keeps the clone's `.git`), `_headers`, and a service worker or manifest of the app's own.
- **No service worker or manifest of your own.** Handroll's service worker opens the app offline and installs updates, and its manifest names the app and draws its icons from `create_app`. Remove a Workbox or `expo-pwa` setup and every `navigator.serviceWorker.register` call, and drop the manifest link from `+html.tsx`.
- **Records through one adapter file.** The web build loads the data client at run time; no npm package stands in for it. In `handroll.ts`:

  ```ts
  // handroll.ts: the web build, served by Handroll.
  const CLIENT = '/_handroll/client.js';
  export async function client() {
    const { handroll } = await import(/* webpackIgnore: true */ CLIENT);
    return handroll;
  }
  ```

  The URL is a variable and the comment is there so the bundler leaves the import alone instead of looking for the file. Beside it, `handroll.native.ts` exports the same functions for a native build, which Metro picks instead: a native build has no Handroll origin to import from, and Hermes cannot compile `import()` of a variable. Until the native build has its own way to your records, its `client()` throws. Every other file imports `./handroll` and never names the client's URL.
- **Run-time styles work.** React Native Web, Reanimated, expo-image and expo-font add `<style>` elements as they run, and each one made with `document.createElement` gets the page's nonce. A `<style>` written with `innerHTML` is still blocked.
- **Deep links.** Every route of Expo Router is an address: `/quests/42` serves `index.html`, which routes itself, and the service worker does the same offline. Keep Expo's absolute asset paths (`/_expo/…`, `/assets/…`) and leave `experiments.baseUrl` unset, so a nested route still finds them.
- **Caching.** Files under `_expo/static/` are named by their content, so the browser keeps each one for a year without asking again. Never change a file there and keep its name.
- **Preview it** like any app. Check the console for CSP violations, then open a deep link directly.
