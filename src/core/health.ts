import { directory } from './db';

/** One read from D1. It names no table, so the directory handle passes it. Rejects when D1 does not answer. */
export async function readDb(env: Env): Promise<void> {
  await directory(env).prepare('SELECT 1').first();
}
