import { html, raw } from 'hono/html';

// The platform's own pages on an app host. Each gets the app CSP; `nonce` is that response's nonce.
type App = { name: string; accent: string };

/** `--accent` and `--on-accent`: black or white, whichever reads better on the accent (WCAG relative luminance). */
export function accentVars(accent: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return `--accent:${accent};--on-accent:${(l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000' : '#fff'}`;
}

// The folded-h mark, the same polygons as web/src/mark.tsx draws: a change to the mark is made in every copy.
const BRAND_FOOT = html`<footer class="brand-foot"><svg class="mark" viewBox="16 10 32 44" aria-hidden="true"><polygon class="crease" points="16,47 26,32.6 16,54"/><polygon class="crease" points="36.3,34 41,24 38,34"/><polygon class="crease" points="38,34 48,34 38,39"/><polygon class="paper" points="16,10 26,10 26,32.6 16,47"/><polygon class="paper" points="16,54 27,54 41,24 30,24"/><polygon class="paper" points="41,24 48,34 38,34"/><polygon class="paper" points="38,39 48,34 48,54 38,54"/></svg><span>Handroll</span></footer>`;

// Handroll's own 4px corners, and the app's icon drawn at 60% on its accent tile with the 14% corner, as the super app shows it.
const shell = (nonce: string, app: Pick<App, 'name' | 'accent'>, title: string, body: unknown, head: unknown = '', foot: unknown = '') => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${app.accent}">
<title>${title}</title>
<link rel="stylesheet" href="/_handroll/base.css">
<style nonce="${nonce}">
:root { ${raw(accentVars(app.accent))}; --radius: 4px; }
main { max-width: 26rem; margin: 2rem auto; text-align: center; }
main > img { width: 96px; height: 96px; padding: 19px; border-radius: 14%; background: var(--accent); display: block; margin: 0 auto 1.25rem; }
button.primary { min-height: 48px; padding: 0 20px; }
.status { min-height: 1.5em; }
.hint { font-size: 0.95rem; }
.brand-foot { max-width: 26rem; margin: 2.5rem auto 0; display: flex; align-items: center; justify-content: center; gap: 7px; color: var(--muted); font-size: 0.85rem; font-weight: 600; }
.brand-foot .mark { width: 13px; height: 18px; flex: none; }
.brand-foot .mark .paper { fill: var(--fg); }
.brand-foot .mark .crease { fill: #c23a2b; }
@media (prefers-color-scheme: dark) { .brand-foot .mark .crease { fill: #ec5a49; } }
</style>
${head}
</head>
<body><main>${body}</main>${foot}</body>
</html>`;

/**
 * Shown on the live host to a browser with no token for this app. Anyone can load it, so it says no more
 * than the manifest and icon already do (name, colour, icon): never what the app stores or may touch.
 */
export const grantPage = (nonce: string, app: App) =>
  shell(
    nonce,
    app,
    `Open ${app.name}`,
    html`<img src="/icon.svg" alt="">
<h1>Open ${app.name} on this device</h1>
<p>It will use only the records you approved for it in Handroll.</p>
<p class="muted">Nothing else in Handroll. You can undo any change it makes.</p>
<button id="confirm" class="primary" type="button">Confirm with passkey</button>
<p id="status" class="status" role="status"></p>`,
    html`<script type="module" src="/_handroll/grant.js" nonce="${nonce}"></script>`,
    BRAND_FOOT,
  );

/** `/install`: Chrome's install prompt where it fires, and the manual route where it does not. */
export const installPage = (nonce: string, app: App) =>
  shell(
    nonce,
    app,
    `Install ${app.name}`,
    html`<img src="/icon.svg" alt="">
<h1>Install ${app.name}</h1>
<p>Put ${app.name} on your home screen. It opens on its own, full screen, and works without a signal.</p>
<button id="install" class="primary" type="button" hidden>Install ${app.name}</button>
<p id="status" class="status" role="status"></p>
<p id="in-app" class="hint" data-os="android" hidden>No button? This page may have opened inside another app, where installing is not offered. <a id="chrome">Open it in Chrome</a>, or use the <strong>⋮</strong> menu, then <strong>Open in Chrome</strong>.</p>
<p class="hint muted" data-os="android">In Chrome you can also open the <strong>⋮</strong> menu, then <strong>Install app</strong>.</p>
<p class="hint" data-os="ios">Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. If Share has no such entry, this page opened inside another app: open it in Safari first.</p>
<p class="hint muted" data-os="other">On a computer, use the install icon in the address bar of Chrome or Edge. On a phone, open this page there.</p>
<p><a href="/">Open ${app.name} here instead</a></p>`,
    html`<link rel="manifest" href="/manifest.webmanifest">
<script type="module" src="/_handroll/client.js" nonce="${nonce}"></script>
<script type="module" nonce="${nonce}">
const button = document.getElementById('install');
const status = document.getElementById('status');
let prompt;
// Only this device's steps are shown. An iPad says it is a Mac, so touch points tell them apart.
const os = /Android/.test(navigator.userAgent) ? 'android' : /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'ios' : 'other';
for (const el of document.querySelectorAll('[data-os]')) el.hidden = el.dataset.os !== os;
// An in-app browser (a Chrome custom tab, as an installed app opens other sites) never offers the install,
// so on Android the page offers the way out to Chrome itself until the prompt shows it is not needed.
const inApp = document.getElementById('in-app');
document.getElementById('chrome').href = 'intent://' + location.host + '/install#Intent;scheme=' + location.protocol.slice(0, -1) + ';package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(location.origin + '/install') + ';end';
if (matchMedia('(display-mode: standalone)').matches) inApp.hidden = true;
// The manifest names the app as its own related application, so Chrome can say whether it is installed already.
navigator.getInstalledRelatedApps?.().then((installed) => {
  if (!installed.length) return;
  inApp.hidden = true;
  status.textContent = 'Already installed. Open it from your home screen.';
}).catch(() => {});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; button.hidden = false; inApp.hidden = true; status.textContent = ''; });
// Chrome's prompt can be shown once. After a choice the button goes until Chrome offers a new prompt, which it may never do;
// tapping a used prompt again throws and does nothing.
button.addEventListener('click', async () => {
  const used = prompt;
  prompt = null;
  button.hidden = true;
  if (!used) return;
  used.prompt();
  const { outcome } = await used.userChoice;
  if (outcome !== 'accepted') status.textContent = os === 'android' ? 'Not installed. You can still use the ⋮ menu, then Install app.' : 'Not installed. You can still use the install icon in the address bar.';
});
addEventListener('appinstalled', () => { button.hidden = true; inApp.hidden = true; status.textContent = 'Installed. Open it from your home screen.'; });
</script>`,
    BRAND_FOOT,
  );

export const messagePage = (nonce: string, app: Pick<App, 'name' | 'accent'>, title: string, text: string) =>
  shell(nonce, app, title, html`<h1>${title}</h1><p>${text}</p>`, '', BRAND_FOOT);
