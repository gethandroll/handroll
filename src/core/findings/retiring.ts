import type { Finding, RetiringLibraries, WrittenFile } from '../../contract';
// @ts-expect-error TS7016: the service worker's own script has no declaration file.
import { NAMED } from '../../../client/sw-libraries.js';

const READ = /\.(?:html|m?js)$/;

/** The rule for a page or script that names a library version with a known problem. It still works, so this is a note. */
export function retiringLibrary(file: WrittenFile, retiring: RetiringLibraries): Finding[] {
  if (file.text === undefined || !READ.test(file.path)) return [];
  const found = new Map<string, Finding>();
  for (const { index, 1: id } of file.text.matchAll(NAMED as RegExp)) {
    if (found.has(id!) || !Object.hasOwn(retiring, id!)) continue;
    const { to, risk } = retiring[id!]!;
    found.set(id!, {
      file: file.path,
      line: file.text.slice(0, index).split('\n').length,
      rule: 'retiring-library',
      message: `${id} has a known problem. ${risk} Import ${to} in its place and try the app in the preview.`,
    });
  }
  return [...found.values()];
}
