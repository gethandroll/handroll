// A page of rows that hold an app's data, bounded by bytes as well as by count: 200 of the largest records are 51 MB,
// more than a Worker should hold for one answer. The page is cut inside the database, so what it leaves out is never read
// into the Worker, and the rows' sizes come from their headers, so nothing past the page is read whole there either.
import { LIMITS } from '../contract';

/** What a row costs an answer beside its data, at most: its ids, kind, times and names. */
const ROW = 500;

/** The bytes a row of `table` counts for, by the columns its data is in. */
export const rowBytes = (...columns: string[]) => `${ROW} + ${columns.map((c) => `COALESCE(octet_length(${c}), 0)`).join(' + ')} AS bytes`;

/**
 * The SQL of one page. `picked` selects the rowid `at` and the `rowBytes` of each candidate, in the order of the page, and
 * ends in a LIMIT of one more than the page may hold; bind its values, then the most rows of the page. The page ends
 * before the row that would take it past `LIMITS.page_bytes`, and always holds one, or a cursor would never pass it.
 * CROSS JOIN looks each row up by its rowid. Read what it answers with `pageOf`.
 */
export const pageSql = (table: string, picked: string) =>
  `SELECT t.*, p.found FROM (
     SELECT at, ROW_NUMBER() OVER so_far AS n, SUM(bytes) OVER so_far AS total, COUNT(*) OVER () AS found
     FROM (${picked}) WINDOW so_far AS (ROWS UNBOUNDED PRECEDING)
   ) p CROSS JOIN ${table} t ON t.rowid = p.at WHERE p.n <= ? AND (p.n = 1 OR p.total <= ${LIMITS.page_bytes}) ORDER BY p.n`;

/** The rows of a page, and whether more follow them. */
export const pageOf = <T extends object>(results: (T & { found: number })[]) => ({
  rows: results.map(({ found: _found, ...row }) => row as unknown as T),
  more: (results[0]?.found ?? 0) > results.length,
});
