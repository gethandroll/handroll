// The libraries every app may import from its own host, at /_handroll/lib/<id>/<file>. `pnpm build:libraries` copies
// the files committed in client/lib/<id>/served/ to web/public/_handroll/lib/, which the build serves as static files,
// so none is in the Worker: only the list of them is, with each file's size, type and hash. An id is `<name>@<exact version>`, and the bytes under it never
// change, so a browser may keep them without asking again.
// It uses what only the Vite build gives (a JSON import, `import.meta.glob`), so core never imports it: the findings
// take the libraries as an argument (src/core/findings).
import retiring from '../client/lib/retiring.json' with { type: 'json' };
import withdrawn from '../client/lib/withdrawn.json';
import { LIBRARY_PREFIX, type RetiringLibraries } from './contract';

export interface LibraryFile {
  path: string;
  size: number;
  type: string;
  sha256: string;
}

const [list] = Object.values(
  import.meta.glob('../web/public/_handroll/lib/list.json', { import: 'default', eager: true }) as Record<string, Record<string, LibraryFile[]>>,
);
if (!list) throw new Error('The libraries are not made: run `pnpm build:libraries`');

/**
 * What a path under /_handroll/lib/ is: a file of a served library, a library that was withdrawn, with the id to
 * import instead, or nothing. Only a path the list holds is ever read from the static files.
 */
export function libraryFile(path: string): LibraryFile | { withdrawn: string; instead: string } | undefined {
  const [id = '', ...rest] = path.startsWith(LIBRARY_PREFIX) ? path.slice(LIBRARY_PREFIX.length).split('/') : [];
  if (Object.hasOwn(withdrawn, id)) return { withdrawn: id, instead: (withdrawn as Record<string, string>)[id]! };
  if (!Object.hasOwn(list, id)) return undefined;
  return list[id]!.find((file) => file.path === rest.join('/'));
}

/** Every served library's files, as a service worker keeps them: the URL and the hash it is kept under. */
export const LIBRARY_INDEX: Record<string, { url: string; revision: string }[]> = Object.fromEntries(
  Object.entries(list).map(([id, files]) => [id, files.map((file) => ({ url: `${LIBRARY_PREFIX}${id}/${file.path}`, revision: file.sha256 }))]),
);

/** The served libraries with a known problem, for the MCP tools to tell an agent by. */
export const RETIRING: RetiringLibraries = retiring;
