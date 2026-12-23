import { html, raw } from 'hono/html';
import { stepsHtml } from 'add-to-home';
import stepsJs from 'add-to-home/browser.js?raw';
import stepsCss from 'add-to-home/steps.css?raw';
import { renderSVG } from 'uqr';

// The platform's own pages on an app host. Each gets the app CSP; `nonce` is that response's nonce.
type App = { name: string; accent: string };

/** The accent of a page that names no app: the platform's own. An app's accent would name it. */
export const PLATFORM_ACCENT = '#c23a2b';

/** `--accent` and `--on-accent`: black or white, whichever reads better on the accent (WCAG relative luminance). */
export function accentVars(accent: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return `--accent:${accent};--on-accent:${(l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000' : '#fff'}`;
}

// The folded-h mark, the same polygons as web/src/mark.tsx draws: a change to the mark is made in every copy.
const BRAND_FOOT = html`<footer class="brand-foot"><svg class="mark" viewBox="16 10 32 44" aria-hidden="true"><polygon class="crease" points="16,47 26,32.6 16,54"/><polygon class="crease" points="36.3,34 41,24 38,34"/><polygon class="crease" points="38,34 48,34 38,39"/><polygon class="paper" points="16,10 26,10 26,32.6 16,47"/><polygon class="paper" points="16,54 27,54 41,24 30,24"/><polygon class="paper" points="41,24 48,34 38,34"/><polygon class="paper" points="38,39 48,34 48,54 38,54"/></svg><span>Handroll</span></footer>`;

// Handroll's own 4px corners, and the app's icon drawn at 60% on its accent tile with the 14% corner, as the super app shows it.
const shell = (nonce: string, accent: string, title: string, body: unknown, head: unknown = '', foot: unknown = '') => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${accent}">
<title>${title}</title>
<link rel="stylesheet" href="/_handroll/base.css">
<style nonce="${nonce}">
:root { ${raw(accentVars(accent))}; --radius: 4px; }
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
 * The grant that could not finish: its code was used, expired, or is not for this browser. Anyone can load it, so it
 * names no app and takes the platform's accent. Opening `/` again starts a fresh grant.
 */
export const grantExpiredPage = (nonce: string, text: string) =>
  shell(
    nonce,
    PLATFORM_ACCENT,
    'Open the app',
    html`<h1>Open the app</h1>
<p>${text}</p>
<p><a href="/">Open the app</a></p>`,
    '',
    BRAND_FOOT,
  );

// The arrow that points at the browser's own menu button, outside the page.
const ARROW = html`<div id="point" class="point" aria-hidden="true"><svg viewBox="0 0 48 64"><path d="M24 60V10M6 28 24 8l18 20" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;

/**
 * `/install`: the browser's own install where it has one, and the steps by hand, in pictures, where it does not. The
 * steps, the guess at the browser and the button are the add-to-home package's. On a computer it also shows `url`, this
 * page's own address, as a QR code, so the app can go from the computer to a phone: the phone opens this page, signs in
 * at the super host if it is new to Handroll, and installs.
 */
export const installPage = (nonce: string, app: App, url: string) =>
  shell(
    nonce,
    app.accent,
    `Install ${app.name}`,
    html`<img src="/icon.svg" alt="">
<h1>Install ${app.name}</h1>
<p>Put ${app.name} on your home screen. It opens on its own, full screen, and works without a signal.</p>
${raw(stepsHtml({ button: `Install ${app.name}`, wrong: 'https://github.com/gethandroll/add-to-home/issues/new?title=' }))}
<div class="on-computer">
<p class="hint">To put ${app.name} on your phone, scan this with its camera.</p>
<figure class="qr">${raw(renderSVG(url, { border: 1 }).replace('<svg ', '<svg role="img" aria-label="QR code for this page" '))}</figure>
<p class="hint">If the phone is new to Handroll, it asks you to sign in first, then comes back to this page.</p>
</div>
<p><a href="/">Open ${app.name} here instead</a></p>
${ARROW}`,
    html`<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">
<style nonce="${nonce}">
${raw(stepsCss)}
.on-computer, .point { display: none; }
.add-to-home[data-on='computer'] ~ .on-computer { display: block; }
/* Chrome's menu button is outside the page: the arrow shows with the steps that name it. */
.add-to-home[data-on]:has(.by-hand:not([hidden]) > [data-set='android']:not([hidden])) ~ .point { display: block; }
.qr { width: 12rem; margin: 0.5rem auto 1rem; }
.qr > svg { display: block; width: 100%; height: auto; border-radius: 8px; }
.point { position: fixed; top: 6px; right: 12px; width: 44px; height: 60px; color: var(--accent); filter: drop-shadow(0 0 2px var(--bg)) drop-shadow(0 0 2px var(--bg)); pointer-events: none; animation: point 1s ease-in-out infinite alternate; }
@keyframes point { to { transform: translateY(12px); } }
@media (prefers-reduced-motion: reduce) { .point { animation: none; } }
</style>
<script type="module" src="/_handroll/client.js" nonce="${nonce}"></script>
<script type="module" nonce="${nonce}">${raw(stepsJs)}</script>`,
    BRAND_FOOT,
  );

/** A message of the platform's. With the owner's cookie it takes the app's accent; for anyone else `app` is left out and it names none. */
export const messagePage = (nonce: string, title: string, text: string, app?: Pick<App, 'accent'>) =>
  shell(nonce, app?.accent ?? PLATFORM_ACCENT, title, html`<h1>${title}</h1><p>${text}</p>`, '', BRAND_FOOT);

/** What a demo's frame may do: run and keep its own storage. Not move the page, open another, start a download or fill the screen, which would hide the tab. Safari refuses the word for locking its orientation, so no demo may. */
const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-modals allow-pointer-lock';
const FEATURES = 'accelerometer; gyroscope; magnetometer; autoplay; clipboard-write; gamepad; screen-wake-lock';

/**
 * Around a demo: the app in a sandboxed frame of another origin, filling the window, and Handroll's tab over it, which
 * client/demo.js puts in `handroll-tab`. The tab comes first, so the keyboard reaches it before the app.
 */
export const demoPage = (
  nonce: string,
  app: App,
  { about, name, frame, path, home, invite }: Record<'about' | 'name' | 'frame' | 'path' | 'home', string> & { invite: boolean },
) => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="${app.accent}">
<meta name="description" content="${about}">
<meta name="apple-mobile-web-app-title" content="${app.name}">
<title>Try ${app.name} · Handroll</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style nonce="${nonce}">
html, body { height: 100%; margin: 0; overflow: hidden; background: ${raw(app.accent)}; }
iframe { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; }
</style>
<script type="module" src="/_handroll/demo.js"></script>
</head>
<body data-app="${app.name}" data-name="${name}" data-home="${home}" data-frame="${frame}"${raw(invite ? ' data-invite' : '')}>
<handroll-tab></handroll-tab>
<iframe src="${frame}${path}" title="${app.name}" sandbox="${SANDBOX}" allow="${FEATURES}"></iframe>
</body>
</html>`;
