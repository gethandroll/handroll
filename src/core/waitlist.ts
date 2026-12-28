import { CoreError, type WaitlistCore, type WaitlistEntry } from '../contract';
import { directory } from './db';
import { PAGE, asked, page } from './find';
import { asAdmin } from './users';

// The waitlist as the admin sees it. People join it at `POST /waitlist` (src/super/landing.ts).

export const waitlist: WaitlistCore = {
  async find(env, admin, find) {
    await asAdmin(env, admin);
    const { q, after } = asked(find);
    // By rowid, the order people joined in. No index is on `created`, so a page ordered by it would read the whole table.
    // Someone who joins meanwhile is after every entry there was, removed ones too (`POST /waitlist` sees to it), so no
    // page repeats or skips one.
    const { results } = await directory(env)
      .prepare('SELECT rowid AS at, email, created FROM waitlist WHERE rowid > ? AND instr(email, ?) > 0 ORDER BY rowid LIMIT ?')
      .bind(after ?? 0, q, PAGE + 1)
      .all<WaitlistEntry & { at: number }>();
    return page(results);
  },

  async remove(env, admin, email) {
    await asAdmin(env, admin);
    const done = await directory(env).prepare('DELETE FROM waitlist WHERE email = ?').bind(String(email)).run();
    if (!done.meta.changes) throw new CoreError(404, 'not_found', 'That address is not on the waitlist.');
  },
};
