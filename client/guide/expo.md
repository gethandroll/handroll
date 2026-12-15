# Expo apps

Choose Expo when the user's app already is an Expo project, or the same code should also build for iOS and Android. Otherwise plain files are faster. Build on your own machine and upload what the build writes.

- **Export one page.** Set `"web": { "output": "single" }` in `app.json`, then `npx expo export --platform web`. `static` output writes styles into `style="…"` attributes, which the content security policy blocks, so the layout falls apart. `server` needs a server.
- **Push `dist/` with git** (read Working with git first). Keep the Expo project outside the clone, export, copy `dist/` over the clone, then commit, push and `git_sync`:

  ```sh
  rsync -a --delete --exclude '.*' --exclude _headers --exclude script.js dist/ <clone>/
  ```

  `--exclude '.*'` leaves out dot paths (`_expo/.routes.json`) and keeps the clone's `.git`; `_headers` is the platform's; `script.js` is the app's script, which the export does not hold and `--delete` would remove.
- **No service worker or manifest of your own.** Handroll's opens the app offline and installs updates, and its manifest draws the icons. Remove a Workbox or `expo-pwa` setup, every `navigator.serviceWorker.register` call and the manifest link in `+html.tsx`.
- **Records through one adapter file.** The web build loads the data client at run time; no npm package stands in for it. In `handroll.ts`:

  ```ts
  const CLIENT = '/_handroll/client.js';
  export async function client() {
    const { handroll } = await import(/* webpackIgnore: true */ CLIENT);
    return handroll;
  }
  ```

  The variable URL and the comment keep the bundler from looking for the file. `handroll.native.ts` exports the same functions for a native build, which Metro picks instead: it has no Handroll origin, and Hermes cannot compile `import()` of a variable. Until it has its own way to your records, its `client()` throws. Import only `./handroll`.
- **Run-time styles work.** A `<style>` made with `document.createElement` (React Native Web, Reanimated, expo-image, expo-font) gets the page's nonce. One written with `innerHTML` is blocked.
- **Deep links.** Every Expo Router route (`/quests/42`) serves `index.html`, which routes itself, offline too. Keep absolute asset paths (`/_expo/…`) and leave `experiments.baseUrl` unset.
- **Caching.** Files under `_expo/static/` are named by content and kept a year: never change one and keep its name.
- **Preview it:** check the console for CSP violations, then open a deep link.
