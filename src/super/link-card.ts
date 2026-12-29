import { html } from 'hono/html';
import { iconPng } from '../icon-png';

// What a chat app shows of a link that shares or copies an app: its name, its line and its icon. The chat app fetches the
// page with no account, so whoever has the link reads these, as they may (web/public/privacy.html).

/** The pixels on each side. A chat app may leave out a small picture. */
const SIZE = 512;

/** The tags for a page's head. `image` is a whole address, on this host: a chat app reads no relative one. */
export const linkCard = ({ title, description, image }: Record<'title' | 'description' | 'image', string>) =>
  html`<meta name="robots" content="noindex">
<meta property="og:site_name" content="Handroll">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${image}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="${SIZE}">
<meta property="og:image:height" content="${SIZE}">
<meta name="twitter:card" content="summary">`;

/** The card's picture: PNG, as chat apps draw no SVG, and with the accent to every edge, as some of them turn a clear corner black. */
export async function linkIcon(ctx: Pick<ExecutionContext, 'waitUntil'>, app: { icon: string; accent: string }) {
  const { png, stand_in } = await iconPng(ctx, app, 'apple', SIZE);
  // A chat app keeps the picture it got, so it is given none rather than a blank one.
  if (stand_in) return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } });
  return new Response(png, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'", 'X-Content-Type-Options': 'nosniff' },
  });
}
