import { LIMITS, type FileEntry, type Findings, type RetiringLibraries, type WrittenFile } from '../../contract';
import { blobs } from '../blobs';
import { check, type Libraries } from './index';

const PAGES = 20; // pages read for their import maps: an app has a few

/** The pages of a draft, or null when they are too many, one is too big to parse or its bytes are gone. */
async function pagesOf(env: Env, entries: FileEntry[]): Promise<WrittenFile[] | null> {
  if (entries.length > PAGES || entries.some((f) => f.size > LIMITS.findings_file_bytes)) return null;
  const pages: WrittenFile[] = [];
  for (const { path, blob, size } of entries) {
    const body = await blobs.get(env, blob);
    if (!body) return null;
    pages.push({ path, text: await new Response(body).text(), size });
  }
  return pages;
}

/**
 * The findings of files of a draft, given its whole file list. A page's import map may give a name, or send a path
 * elsewhere, so when an import may be a break, the pages not among `written` are read before it is reported.
 */
export async function checkDraft(env: Env, written: WrittenFile[], entries: FileEntry[], libraries: Libraries, retiring: RetiringLibraries): Promise<Findings> {
  const paths = new Set(entries.map((f) => f.path));
  const found = check(written, paths, libraries, retiring);
  const given = new Set(written.map((f) => f.path));
  const others = entries.filter((f) => /\.html$/i.test(f.path) && !given.has(f.path));
  if (others.length === 0 || ![...found.breaks, ...found.notes].some((f) => ['bare-import', 'missing-path', 'other-host', 'ts-not-served'].includes(f.rule)))
    return found;
  return check(written, paths, libraries, retiring, await pagesOf(env, others));
}
