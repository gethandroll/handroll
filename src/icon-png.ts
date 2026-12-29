// The PNG copies of an app's icon, drawn once and kept: an app host serves them, and so does a link that gives the app away.
import { sha256Hex } from './core/auth';
import { framed, type IconVariant } from './icon-frame';

// The Worker is typed with the DOM lib, which does not know the Workers default cache.
export const edgeCache = (caches as unknown as { default: Cache }).default;

/**
 * What a drawing is kept under, and its ETag: the hash of what it is drawn from, its size, the frame and the icon. So a
 * 304 and a cached copy cost no rendering, and a frame that a release changes reaches every app.
 */
export const iconHash = (icon: string, accent: string, variant: IconVariant, size: number) => sha256Hex(`${size}\n${framed('', accent, variant)}\n${icon}`);
// On a host nothing routes to. Exported for the test of a drawing that never finished.
export const iconCacheKey = (blob: string) => `https://icons.invalid/${blob}`;

/** The icon as PNG, for what takes no SVG. Only a miss loads the renderer. `stand_in` is true for the bare accent, which nobody may keep. */
export async function iconPng(
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  { icon, accent }: { icon: string; accent: string },
  variant: IconVariant,
  size: number,
): Promise<{ png: ReadableStream | Uint8Array<ArrayBuffer>; stand_in: boolean }> {
  const key = iconCacheKey(await iconHash(icon, accent, variant, size));
  const hit = await edgeCache.match(key);
  if (hit?.body) return { png: hit.body, stand_in: false };
  const { renderIcon } = await import('./icon-draw');
  // An SVG can be small and still cost more to draw than a request is allowed (a filter over a huge region), and
  // these routes are public. So a drawing is marked before it starts and the mark comes off when it ends. A mark
  // still there means a drawing is under way or died: this request gets the bare accent, uncached, and draws nothing.
  const drawing = `${key}/drawing`;
  if (await edgeCache.match(drawing)) return { png: await renderIcon('<svg xmlns="http://www.w3.org/2000/svg"/>', accent, variant, size), stand_in: true };
  await edgeCache.put(drawing, new Response('', { headers: { 'cache-control': 'public, max-age=86400' } }));
  const png = await renderIcon(icon, accent, variant, size);
  ctx.waitUntil(
    Promise.all([
      edgeCache.put(key, new Response(png, { headers: { 'cache-control': 'public, max-age=31536000, immutable' } })),
      edgeCache.delete(drawing),
    ]).catch(() => {}),
  );
  return { png, stand_in: false };
}
