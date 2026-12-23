export const ICON_POLICY = "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; sandbox";

/**
 * The headers an app's SVG icon is served with, wherever it is served. An icon is written by whoever wrote the app, for
 * use through <img>, where none of this changes how it is drawn. Opened at its own address it is a document on that
 * host: one that loads and runs nothing, has an origin of its own and sends no form. The charset is named so the
 * browser reads the same characters that were checked when the icon was stored, whatever its XML declaration says.
 */
export const iconHeaders = (cache: string) => ({
  'content-type': 'image/svg+xml; charset=utf-8',
  'content-security-policy': ICON_POLICY,
  'cache-control': cache,
  'x-content-type-options': 'nosniff',
});
