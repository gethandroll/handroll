import { CoreError, type Find, type Found } from '../contract';

// What the admin's lists share: how a search is read, and how a page ends. Each list pages by rowid, the order its rows
// were added in, so a page costs the rows it passes and no sort.

/** Rows in one page: a phone draws them at once, and a search is quicker than a long scroll. */
export const PAGE = 50;

/** The words looked for, '' for all, the filter's SQL, and the rowid the page starts after, null for the first page. */
export function asked({ q, show, cursor }: Find, shows: Record<string, string> = {}): { q: string; where: string; after: number | null } {
  if (show && !(typeof show === 'string' && Object.hasOwn(shows, show))) throw new CoreError(400, 'bad_request', 'The list has no such filter');
  if (cursor && !(typeof cursor === 'string' && /^\d{1,15}$/.test(cursor))) throw new CoreError(400, 'bad_request', 'bad cursor');
  return {
    q: typeof q === 'string' ? q.trim().toLowerCase().slice(0, 100) : '',
    where: shows[(show as string) || 'all'] ?? '1',
    after: cursor ? Number(cursor) : null,
  };
}

/** The page of rows read with a limit of `PAGE + 1`: the one too many says that there is another page. `at` is a row's rowid. */
export function page<T extends { at: number }>(rows: T[]): Found<Omit<T, 'at'>> {
  const kept = rows.slice(0, PAGE);
  return { items: kept.map(({ at: _, ...row }) => row), cursor: rows.length > PAGE ? String(kept[PAGE - 1]!.at) : null };
}

export const num = (n: number) => n.toLocaleString('en-US');
/** "340 bytes", "12 kB", "2 MB", "1.4 GB", "10 GB". */
export const sizeWords = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1).replace('.0', '')} GB`
    : bytes >= 1e6
      ? `${Math.round(bytes / 1e6)} MB`
      : bytes >= 1000
        ? `${Math.round(bytes / 1000)} kB`
        : `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
