// Pictures an agent asks Handroll to save from other sites. The agent names the addresses, Handroll fetches each once
// (src/core/outside-file.ts), and what is a picture is kept as a file, for a record to name.
//
// An address is a message to whoever runs its site, so a misled agent could send the owner's records out in one. No
// check of an address stops that while any site is allowed. What holds it down is that only an agent can ask, never an
// app's own code; that an owner's agents have `LIMITS.user_imports_per_day` addresses a day between them; and that every
// address is in the app's history before the first of them is asked, for `LIMITS.history_days` days.
import { CoreError, LIMITS, type Actor, type EventAction, type FileView } from '../contract';
import { owned } from './db';
import { files } from './files';
import { historyGuard, historyRefused, jsonBytes, untilMidnight } from './history';
import { newcomerGuard } from './newcomers';
import { fetchOutside, type NoFile } from './outside-file';
import { countWrite } from './ratelimit';
import { loadApp, reachRecords } from './records';

/** Why a picture was not saved. `no_room` is any refusal to keep it, such as an account whose files are full. */
export type PictureRefusal = Exclude<NoFile, 'type'> | 'not_a_picture' | 'no_room';

export type ImportedPicture = { address: string; file: Pick<FileView, 'id' | 'content_type' | 'size'> } | { address: string; refused: PictureRefusal };

/** How many pictures are held in memory at once: each may be `LIMITS.attachment_bytes`, and other requests share the Worker's 128 MB.
 * This holds for one call. Several calls at once by one owner can pass it, which is accepted: it takes many pictures near the limit. */
const AT_ONCE = 2;

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

/** The type of a picture by its first bytes: one of the types a record's file is shown as. Null for anything else, SVG among it, since it can hold a script. */
export function pictureType(head: Uint8Array): string | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (ascii(head, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (/^GIF8[79]a$/.test(ascii(head, 0, 6))) return 'image/gif';
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return 'image/webp';
  if (ascii(head, 4, 8) === 'ftyp') {
    // The box's size, its name, the main brand, a version, and then every other brand the file can be read as.
    const end = Math.min(new DataView(head.buffer, head.byteOffset).getUint32(0), head.byteLength);
    for (let at = 8; at + 4 <= end; at += at === 8 ? 8 : 4) if (/^avi[fs]$/.test(ascii(head, at, at + 4))) return 'image/avif';
  }
  return null;
}

/**
 * Writes the addresses to the app's history and counts them, in one batch, so that two calls at once cannot pass the
 * day's limit together. Past it nothing is written and the call is refused.
 */
async function note(env: Env, actor: Actor, appId: string, kind: string, addresses: string[]) {
  const now = Date.now();
  const db = owned(env, actor.owner);
  // One too long to be asked is kept as far as one that could be.
  const after = JSON.stringify({ kind, addresses: addresses.map((address) => address.slice(0, LIMITS.import_address_chars)) });
  try {
    await db.batch([
      db
        .prepare('INSERT INTO events (owner, app_id, actor_type, actor_id, actor_name, action, after, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(actor.owner, appId, actor.type, actor.id, actor.name, 'file.import' satisfies EventAction, after, now),
      db
        .prepare(
          `INSERT INTO usage (app_id, day, counter, n) VALUES (?1, ?2, 'imports', ?3)
           ON CONFLICT (app_id, day, counter) DO UPDATE SET n = n + excluded.n
           RETURNING CASE WHEN n <= ${LIMITS.user_imports_per_day} THEN 1 ELSE json_extract('{}', 'imports:' || n) END AS within`,
        )
        .bind(`owner:${actor.owner}`, new Date(now).toISOString().slice(0, 10), addresses.length),
      historyGuard(env, actor.owner, jsonBytes(after), now),
      newcomerGuard(env, actor.owner, 300 + jsonBytes(after), now),
    ]);
  } catch (error) {
    const past = /imports:(\d+)/.exec(String(error));
    if (!past) throw historyRefused(error, now) ?? error;
    const left = LIMITS.user_imports_per_day - (Number(past[1]) - addresses.length);
    throw untilMidnight(
      `This account's agents have ${left} of their ${LIMITS.user_imports_per_day} picture addresses left today, and this call has ${addresses.length}. Nothing was fetched.`,
      now,
    );
  }
}

/** Saves the picture at each address as a file for a record of `kind`. An address that gives none says why, and stops no other. */
export async function importPictures(env: Env, actor: Actor, appId: string, { kind, addresses }: { kind: string; addresses: string[] }) {
  if (actor.type !== 'agent')
    throw new CoreError(
      403,
      'forbidden',
      "Only a connected agent can save pictures from other sites. A page saves a person's own picture with handroll.files.put.",
    );
  const ctx = await loadApp(env, actor, appId);
  reachRecords(actor, ctx);
  const def = ctx.kinds.get(kind);
  if (!def) throw new CoreError(422, 'invalid', `unknown kind "${kind}"`, { field: 'kind' });
  if (!def.file_fields?.length)
    throw new CoreError(
      422,
      'invalid',
      `"${kind}" has no file field, so its records cannot hold a picture. Add a string field to it with change_app_kinds, and name it in file_fields.`,
      { field: 'kind' },
    );
  if (addresses.length < 1 || addresses.length > LIMITS.import_addresses)
    throw new CoreError(400, 'bad_request', `Name 1 to ${LIMITS.import_addresses} addresses a call.`);
  await countWrite(env, actor, addresses.length);
  await note(env, actor, appId, kind, addresses);

  const call = AbortSignal.timeout(LIMITS.import_call_ms);
  const save = async (address: string): Promise<ImportedPicture> => {
    const found = await fetchOutside(env, {
      address,
      chars: LIMITS.import_address_chars,
      hopChars: LIMITS.import_hop_chars,
      redirects: LIMITS.import_redirects,
      bytes: LIMITS.attachment_bytes,
      typeOf: pictureType,
      signal: AbortSignal.any([call, AbortSignal.timeout(LIMITS.import_ms)]),
    });
    if ('refused' in found) return { address, refused: found.refused === 'type' ? 'not_a_picture' : found.refused };
    const { bytes, type } = found;
    try {
      const body = new Response(bytes).body!;
      const { file } = await files.put(env, actor, appId, { id: crypto.randomUUID(), kind, type, length: bytes.byteLength, body, counted: true });
      return { address, file: { id: file.id, content_type: file.content_type, size: file.size } };
    } catch (error) {
      // The pictures saved before this one are still answered, whatever went wrong with it.
      if (!(error instanceof CoreError)) console.error('picture import: a picture could not be kept', error);
      return { address, refused: 'no_room' };
    }
  };

  const pictures: ImportedPicture[] = [];
  let next = 0;
  const worker = async () => {
    while (next < addresses.length) {
      const i = next++;
      pictures[i] = await save(addresses[i]!);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return { pictures };
}
