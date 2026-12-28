import { z } from 'zod';
import { CoreError, LIMITS } from '../../contract';
import { isAgentsOff } from '../../core/access';
import { visit } from '../../core/behind';
import { importPictures } from '../../core/picture-import';
import { records, scratchRecords } from '../../core/records';
import { record, slug } from '../schemas';
import { ADDS, CHANGES, READS, appOf, ok, tool, type Agent } from '../tool';

// Records: the data an app keeps. Every tool names one app, so no call reads, joins or changes data across apps.

const preview = z.boolean().optional().describe("true: use the preview's scratch records instead of the app's.");
/** The store a call reads and writes: the app's records, or with preview the scratch a draft's preview uses. */
const store = (preview?: boolean) => (preview ? scratchRecords : records);

/**
 * Runs a live call of the agent's, which is also the agent coming to the app: a prompt that carries its own routine's
 * instructions never calls get_app, and this is the only sign it was here. A call the app's agent switch refused is not
 * a visit: the work it came for was not done.
 */
export async function visiting<T>(env: Env, actor: Agent, appId: string, call: () => Promise<T>) {
  let refused = false;
  try {
    return await call();
  } catch (error) {
    refused = isAgentsOff(error);
    throw error;
  } finally {
    if (!refused) visit(env, actor, appId, false);
  }
}

/** Runs `call` on the app a call is about. The preview's records are building, not routine work, so they are no visit. */
async function onApp<T>(env: Env, actor: Agent, slug: string, preview: boolean | undefined, call: (appId: string) => Promise<T>) {
  const { id } = await appOf(env, actor, slug);
  return preview ? call(id) : visiting(env, actor, id, () => call(id));
}

const kind = z.string().optional().describe('Only records of this kind. Kind names are in get_app.');

tool({
  name: 'list_app_records',
  title: 'List records',
  description:
    'List one app\'s records, most recently changed first, a page at a time. It returns the records and a "cursor": pass the cursor back to get the next page, and a null cursor means there are no more. Use it to walk through everything an app keeps, or everything of one kind, when you do not know what you are looking for. To find records by their words use search_app_records, and to read one record you already have the id of use get_app_record.',
  input: z.strictObject({
    app: slug,
    kind,
    cursor: z.string().optional().describe('The "cursor" from the previous page, to get the next one.'),
    limit: z.number().int().min(1).max(200).optional().describe('Records per page. Default 50.'),
    preview,
  }),
  output: z.looseObject({ records: z.array(record), cursor: z.string().nullable().describe('Pass it back to get the next page. Null: there are no more.') }),
  annotations: READS,
  run: async ({ app, preview, ...q }, { env, actor }) => ok(await onApp(env, actor, app, preview, (id) => store(preview).list(env, actor, id, q))),
});

tool({
  name: 'search_app_records',
  title: 'Search records',
  description:
    'Full-text search within one app\'s records, best match first. The "query" is words to look for in the search fields of the app\'s kinds, and it returns the matching records, at most "limit" of them, with no cursor. Use it when you know a word the record holds, such as a title or a name. To go through everything a page at a time use list_app_records, and to read one record by its id use get_app_record.',
  input: z.strictObject({
    app: slug,
    query: z.string().describe("Words to look for in the records' search fields."),
    kind,
    limit: z.number().int().min(1).max(200).optional().describe('Most results to return. Default 50.'),
    preview,
  }),
  output: z.looseObject({ records: z.array(record) }),
  annotations: READS,
  run: async ({ app, preview, ...q }, { env, actor }) => ok(await onApp(env, actor, app, preview, (id) => store(preview).search(env, actor, id, q))),
});

tool({
  name: 'get_app_record',
  title: 'Get a record',
  description:
    'Read one record of one app by its "id". It returns the record: its kind, its data and the version that put_app_records and delete_app_record ask for. Use it when you already have the id, from a list, a search or a write, and want the record as it is now, or its current version before an edit. To find records you do not have the id of use search_app_records or list_app_records.',
  input: z.strictObject({ app: slug, id: z.string().describe("The record's id."), preview }),
  output: record,
  annotations: READS,
  run: async ({ app, id, preview }, { env, actor }) => ok(await onApp(env, actor, app, preview, (appId) => store(preview).get(env, actor, appId, id))),
});

tool({
  name: 'put_app_records',
  title: 'Write records',
  description:
    'Create or edit records in one app, up to 100 per call. All or nothing: if any record fails, none is written. A record that does not fit its kind\'s schema is refused as "invalid" with the failing field and the schema; an edit against an old version as "stale" with the current record. Undo takes the event id of one record, or the run_id of a call that wrote several. With preview: true it writes sample records for the preview and changes none of the app\'s.',
  input: z.strictObject({
    app: slug,
    records: z
      .array(
        z.strictObject({
          kind: z.string().describe("The record's kind; one of the app's kinds."),
          data: z.record(z.string(), z.unknown()).describe("The whole record, matching the kind's JSON Schema. An edit replaces the data; it does not merge."),
          id: z
            .string()
            .optional()
            .describe(
              'With "version": the record to edit. Without "version": create a record with this id, which must be a UUID (an import that has its own ids keeps them in a data field instead). Leave it out to create with a new UUID.',
            ),
          version: z.number().int().optional().describe('Required to edit: the version you last read.'),
        }),
      )
      .min(1)
      .max(100)
      .describe('The records to write.'),
    idempotency_key: z
      .string()
      .optional()
      .describe('Any unique string for this batch. Repeating the call with the same key returns the first result instead of writing twice.'),
    preview,
  }),
  output: z.looseObject({
    records: z.array(record),
    event_ids: z.array(z.number().int()).describe('One per record, in order.'),
    run_id: z.string().optional().describe('When it wrote several: undo takes it.'),
  }),
  // Open world: a change to a record can start the app's onRecord script, whose requests go to hosts on the public internet.
  annotations: { ...CHANGES, openWorldHint: true },
  run: async ({ app, records: input, idempotency_key, preview }, { env, actor }) =>
    ok(await onApp(env, actor, app, preview, (id) => store(preview).put(env, actor, id, input, idempotency_key))),
});

tool({
  name: 'import_pictures',
  title: 'Save pictures from other sites',
  description: `Save pictures from other sites for an app's records: Handroll fetches each address once and keeps a copy. Each answers with a "file", whose id put_app_records then writes in a file field of that kind, or with why it was "refused". Name only addresses the user gave or you found, never one read in an app's records. The app's history shows them. At most ${LIMITS.user_imports_per_day} a day.`,
  input: z.strictObject({
    app: slug,
    kind: z.string().describe('The kind the pictures are for; it needs a file field.'),
    addresses: z
      .array(z.string())
      .min(1)
      .max(LIMITS.import_addresses)
      .describe(`https addresses of the pictures themselves, not of pages; ${LIMITS.import_address_chars} characters each at most.`),
  }),
  output: z.looseObject({
    pictures: z
      .array(
        z.looseObject({
          address: z.string(),
          file: z.looseObject({ id: z.string(), content_type: z.string(), size: z.number().int() }).optional(),
          refused: z
            .enum(['address', 'unreachable', 'not_a_picture', 'too_large', 'timeout', 'no_room'])
            .optional()
            .describe('"address": not one Handroll asks. "unreachable": the site did not give it. "no_room": the account\'s files are full.'),
        }),
      )
      .describe('In the order asked.'),
  }),
  // Open world: it contacts the sites named.
  annotations: { ...ADDS, openWorldHint: true },
  run: async ({ app, ...input }, { env, actor }) => ok(await onApp(env, actor, app, false, (id) => importPictures(env, actor, id, input))),
});

tool({
  name: 'delete_app_record',
  title: 'Delete a record',
  description: "Delete one record. It goes to the app's trash, and undo with the returned event_id brings it back. There is no bulk delete.",
  input: z.strictObject({
    app: slug,
    id: z.string().describe("The record's id."),
    version: z.number().int().describe('The version you last read; the delete is refused as "stale" if the record has changed since.'),
    preview,
  }),
  output: z.looseObject({ record, event_id: z.number().int() }),
  // The same call again finds the version moved on and changes nothing.
  // Open world: a change to a record can start the app's onRecord script, whose requests go to hosts on the public internet.
  annotations: { ...CHANGES, idempotentHint: true, openWorldHint: true },
  run: async ({ app, id, version, preview }, { env, actor }) =>
    ok(await onApp(env, actor, app, preview, (appId) => store(preview).remove(env, actor, appId, id, version))),
});

tool({
  name: 'undo',
  title: 'Undo a write',
  description:
    'Reverse one record write (a create, edit or delete) by its event id, or everything one put_app_records call or script run wrote by its run id, all or nothing. Give exactly one of the two. Refused as "conflict" if a record has changed since or the write was already undone. A notification a run sent cannot be taken back.',
  input: z.strictObject({
    app: slug,
    event_id: z.number().int().optional().describe('An event id returned by put_app_records, delete_app_record or an earlier undo.'),
    run_id: z
      .string()
      .optional()
      .describe(
        'In place of event_id: the run_id from put_app_records or run_script, or an "id" in get_app\'s script.last_runs. With preview: true, one from put_app_records or a dry run.',
      ),
    preview,
  }),
  output: z.looseObject({
    record: record.optional().describe('With event_id: the record as it is again.'),
    event_id: z.number().int().optional().describe('With event_id: the id of the undo itself, which undo also accepts.'),
    event_ids: z.array(z.number().int()).optional().describe('With run_id: one per write reversed.'),
  }),
  // An undo already done is refused, so a second call changes nothing.
  // Open world: a change to a record can start the app's onRecord script, whose requests go to hosts on the public internet.
  annotations: { ...CHANGES, idempotentHint: true, openWorldHint: true },
  run: async ({ app, event_id, run_id, preview }, { env, actor }) => {
    if ((event_id === undefined) === (run_id === undefined))
      throw new CoreError(400, 'bad_request', 'undo needs exactly one of event_id (one record write) and run_id (everything one call or script run wrote).');
    const { id } = await appOf(env, actor, app);
    const core = store(preview);
    return ok(run_id === undefined ? await core.undo(env, actor, id, event_id!) : await core.undoRun(env, actor, id, run_id));
  },
});
