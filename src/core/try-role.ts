import type { Handle, Owner } from '../contract';

/** The statements that end an account's leave to have try pages, and every page it has (src/core/try-pages.ts). */
export const endRole = (db: Handle<'crossing'>, owner: Owner, now: number) => [
  db.prepare('UPDATE users SET try_pages = 0 WHERE id = ?').bind(owner),
  db.prepare("UPDATE try_pages SET ended = ?, page = '' WHERE owner = ? AND ended IS NULL").bind(now, owner),
];
