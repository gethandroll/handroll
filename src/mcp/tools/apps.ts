import { z } from 'zod';
import { CoreError, LIMITS, type AppDetail, type Findings, type Gated, type Owner, type ScriptGrants, type WrittenFile } from '../../contract';
import { readAccess } from '../../core/access';
import { apps, writeFiles } from '../../core/apps';
import { approvals } from '../../core/approvals';
import { auth, originOf, sha256Hex } from '../../core/auth';
import { visit } from '../../core/behind';
import { blobs } from '../../core/blobs';
import { checkDraft } from '../../core/findings/draft';
import { newestId } from '../../core/findings/js';
import { libraries } from '../../core/libraries';
import { preferences } from '../../core/preferences';
import { didNotStart, publishCheck } from '../../core/publish-check';
import { scratch } from '../../core/scratch';
import { users } from '../../core/users';
import { appHost } from '../../host';
import { awaited, gated, settled } from '../gated';
import {
  MB,
  appAbout,
  appBrief,
  appShortcuts,
  appAccent,
  appShort,
  appShortView,
  appShortWithoutGit,
  appDetail,
  appDetailWithoutGit,
  appGrants,
  appIcon,
  appName,
  appSummary,
  appView,
  approvalShort,
  approvalList,
  fileEntry,
  gated as gatedOutput,
  gatedAsked,
  kindDef,
  reason,
  recordGrants,
  routinesInput,
  slug,
  toBase64,
} from '../schemas';
import { layerNames, layerOf, resolveLayers } from '../../layers';
import { LIBRARY_INDEX, RETIRING } from '../../libraries';
import { CHATGPT_SECTIONS, GUIDE_SECTIONS, guideSection, layerGuide, type GuideSection } from '../skills';
import { ADDS, CHANGES, READS, appOf, followsTasks, ok, throughChatGPT, tool } from '../tool';

// Apps: looking at them, creating them, writing their files, publishing, and the changes that wait for the owner.

const PREVIEW_TTL_MS = 3_600_000;
const NEEDS_APPROVAL = 'Needs the user\'s approval unless they turned that off: until they approve, the result is "pending" and nothing has changed.';

const READ_GUIDE =
  'The authoring guide for Handroll apps: how to decide an app with the user, the work you keep doing with its records, the files an app is made of, the data client, the component library, the preview cycle and good practice. Without "section" it returns the core guide, which says when to read each other section. Read it before proposing an app or writing app files. The same text is the skill "build-a-handroll-app".';

/** What each part of the guide is, for read_guide's "section". */
const SECTION_ABOUT: Record<GuideSection, string> = {
  design: 'how the screens look, read and move, and the checks before publishing',
  scripts: "an app's server-side script.js",
  ai: 'a script asking AI to sort and decide; it writes no text',
  connectors: 'a script reaching another service',
  git: 'working on an app with git',
  browser: 'libraries, WebAssembly, WebGPU, camera and sensors',
  existing: 'an app made elsewhere',
  shared: 'an app other people use too',
};

const guideInput = (sections: [GuideSection, ...GuideSection[]]) =>
  z.strictObject({
    section: z
      .enum(sections)
      .optional()
      .describe(`One part of the guide in full: ${sections.map((section) => `"${section}" (${SECTION_ABOUT[section]})`).join(', ')}.`),
    layer: z.string().optional().describe('A layer\'s guide, as "games".'),
  });

/** What read_guide answers: a layer's guide, one part, or the core. */
function readGuide({ section, layer }: { section?: GuideSection; layer?: string }, git: boolean) {
  if (layer === undefined) return { content: [{ type: 'text' as const, text: guideSection(section, git) }] };
  if (section) throw new CoreError(422, 'invalid', 'Give "section" or "layer", not both', { field: 'layer' });
  const found = layerOf(layer);
  if (!found) throw new CoreError(422, 'invalid', `There is no layer "${layer}". The layers are: ${layerNames().join(', ') || 'none'}`, { field: 'layer' });
  return { content: [{ type: 'text' as const, text: layerGuide(found) }] };
}

// A tool, because tools are the one MCP feature every client hands to its model. Clients that load skills get the same
// text as the skill, a file at a time. An agent connected through ChatGPT gets the guide without its git parts.
tool({
  name: 'read_guide',
  title: 'Read the app authoring guide',
  description: READ_GUIDE,
  input: guideInput(GUIDE_SECTIONS),
  annotations: READS,
  // Prose that the agent is meant to read whole: let clients that cut long results keep it in the conversation.
  // One of the three tools every Handroll conversation starts with: Claude Code loads these up front, not on demand.
  meta: { 'anthropic/maxResultSizeChars': 200_000, 'anthropic/alwaysLoad': true },
  run: async (input) => readGuide(input, true),
  chatgpt: {
    input: guideInput(CHATGPT_SECTIONS),
    run: async (input: { section?: GuideSection; layer?: string }) => readGuide(input, false),
  },
});

tool({
  name: 'list_apps',
  title: 'List apps',
  description: "List the user's Handroll apps: slug, name, URL, and which version is live or in draft.",
  input: z.strictObject({}),
  output: z.looseObject({
    apps: z.array(appSummary).describe('By name.'),
    preferences: z
      .string()
      .describe(
        "The user's own words about how they like their apps; empty when they wrote none. Follow them unless the request in the conversation says otherwise.",
      ),
  }),
  annotations: READS,
  meta: { 'anthropic/alwaysLoad': true },
  // The note travels in this result and nowhere else: the tool list, the instructions and the guide are the same for
  // every user and may be kept by a shared cache.
  run: async (_, { env, actor }) => {
    const [list, note] = await Promise.all([apps.list(env, actor), preferences.get(env, actor)]);
    // Said only to an agent held to some apps, so it does not tell its user that an app they have is gone.
    const limited =
      actor.reach && 'The user lets you reach only these apps and those you make. They may have others: they can add one for you in Handroll, under Settings.';
    return ok({ apps: list, preferences: note, ...(limited && { limited }) });
  },
});

tool({
  name: 'get_app',
  title: 'Get an app',
  description:
    "Everything about one app, starting with its brief (what it is for): read that first. Its kinds with their JSON Schemas and record counts, what the installed app may do (grants), the version history, the files of the draft (or of the live version when there is no draft), its script's grants and last runs, its git state, the errors its pages met, and your requests for it that still wait for the user.",
  input: z.strictObject({ app: slug }),
  chatgpt: {
    description:
      "Everything about one app, starting with its brief (what it is for): read that first. Its kinds with their JSON Schemas and record counts, what the installed app may do (grants), the version history, the files of the draft (or of the live version when there is no draft), its script's grants and last runs, the errors its pages met, and your requests for it that still wait for the user.",
    output: appDetailWithoutGit,
  },
  output: appDetail,
  annotations: READS,
  meta: { 'anthropic/alwaysLoad': true },
  run: async ({ app }, { env, actor }) => {
    const { id } = await appOf(env, actor, app);
    const [detail, ids] = await Promise.all([apps.get(env, actor, id), libraries.forApp(env, actor, id)]);
    // Reading an app is how an agent gets a routine's instructions, so it is taken as coming for the routine; not when the
    // app's agent switch is off, since the routine cannot then do its work. Only an agent that holds a routine asks.
    if (detail.routines.some((r) => r.agent?.id === actor.id) && (await readAccess(env, actor.owner, id)).agent_records) visit(env, actor, id, true);
    const named =
      ids &&
      ids.map((library) => {
        const problem = RETIRING[library];
        return {
          id: library,
          newest: newestId(library.split('@')[0]!, LIBRARY_INDEX),
          ...(problem && { retiring: { to: problem.to, why: problem.risk } }),
        };
      });
    return ok({ ...appView(detail, !throughChatGPT()), libraries: named });
  },
});

// ---- files -------------------------------------------------------------------

/** The most bytes get_app_file returns as base64: a larger binary costs the agent more context than it is worth. */
const BASE64_READ_BYTES = 1_000_000;

type FileInput = string | { base64: string; sha256?: string | undefined } | null;

/** The bytes of a `{ base64, sha256? }` file. A `sha256` that is not the digest of the bytes means they were damaged on the way: refuse them. */
async function fromBase64(path: string, { base64, sha256 }: { base64: string; sha256?: string | undefined }) {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  } catch {
    throw new CoreError(
      422,
      'invalid',
      `files["${path}"].base64 is not valid base64. Send the file's bytes in standard base64 (A-Z, a-z, 0-9, +, /, = padding), with no data: URL prefix.`,
      { field: `files.${path}` },
    );
  }
  if (sha256 !== undefined) {
    const actual = await sha256Hex(bytes);
    if (actual !== sha256)
      throw new CoreError(
        422,
        'invalid',
        `files["${path}"].sha256 is ${sha256}, but the bytes received hash to ${actual}: the file was damaged on the way, or the digest is not lower-case hex. Nothing was stored. Send the file again.`,
        { field: `files.${path}` },
      );
  }
  return bytes;
}

/** What write_app_files' `files` hand to core: text as it is, base64 as bytes, null to delete. */
const decoded = async (files: Record<string, FileInput> = {}) =>
  Object.fromEntries(
    await Promise.all(
      Object.entries(files).map(async ([path, value]) => [path, value !== null && typeof value === 'object' ? await fromBase64(path, value) : value] as const),
    ),
  );

/**
 * One file of the draft (else live) with its bytes, or null. `text` is set when the file is text: its content
 * type is a text one (core gives those a utf-8 charset) or unknown (octet-stream), and the bytes are valid UTF-8.
 */
async function readFile(env: Env, owner: Owner, appId: string, path: string, maxBinary = Infinity) {
  const entry = await apps.entry(env, owner, appId, path, true);
  if (!entry) return null;
  const textual = /charset=utf-8|^application\/octet-stream$/.test(entry.content_type);
  if (!textual && entry.size > maxBinary) return { entry };
  const body = await blobs.get(env, entry.blob);
  if (!body) throw new CoreError(404, 'not_found', `The content of "${path}" is missing from storage. Upload the file again with write_app_files.`);
  const bytes = new Uint8Array(await new Response(body).arrayBuffer());
  let text: string | undefined;
  if (textual) {
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      // not text after all
    }
  }
  return { entry, bytes, text };
}

/** Times one call's edits are made again because another write changed a file while they were being made. */
const EDIT_TRIES = 5;

/** The full new text of each file named in `edits`, and the blob each was read as: every old_string must occur exactly once. */
async function edited(
  env: Env,
  owner: Owner,
  appId: string,
  files: Record<string, FileInput> | undefined,
  edits: { path: string; old_string: string; new_string: string }[] = [],
) {
  // Maps, and own keys alone: a file may be named `constructor`.
  const out = new Map<string, string>();
  const from = new Map<string, string>();
  for (const [i, { path, old_string, new_string }] of edits.entries()) {
    if (files && Object.hasOwn(files, path))
      throw new CoreError(400, 'bad_request', `"${path}" is in both files and edits. Send its full text in files, or edit it, not both.`);
    let text = out.get(path);
    if (text === undefined) {
      const found = await readFile(env, owner, appId, path);
      if (!found) throw new CoreError(404, 'not_found', `edits[${i}]: no file "${path}" to edit. get_app lists the files.`);
      if (found.text === undefined)
        throw new CoreError(
          422,
          'invalid',
          `edits[${i}]: "${path}" (${found.entry.content_type}) is not UTF-8 text, so it cannot be edited. Replace the whole file with files: {"${path}": {"base64": "..."}}.`,
          { field: `edits.${i}.path` },
        );
      text = found.text;
      from.set(path, found.entry.blob);
    }
    const count = text.split(old_string).length - 1;
    if (count !== 1)
      throw new CoreError(
        409,
        'conflict',
        `edits[${i}]: old_string occurs ${count} times in "${path}"; it must occur exactly once. ${count ? 'Include more surrounding text.' : 'Read the current text with get_app_file.'}`,
        { path, occurrences: count },
      );
    out.set(
      path,
      text.replace(old_string, () => new_string),
    );
  }
  return { out: Object.fromEntries(out), from: Object.fromEntries(from) };
}

tool({
  name: 'get_app_file',
  title: 'Read an app file',
  description: `Read one file of an app: from the draft when there is one, otherwise from the live version. A text file comes back in "content"; any other file in "base64". A file that is not text and is larger than ${MB(BASE64_READ_BYTES)} is refused, with its blob, size and content type in the error.`,
  input: z.strictObject({ app: slug, path: z.string().describe('A path from get_app\'s "files", for example "app.js".') }),
  output: z.looseObject({
    ...fileEntry.shape,
    content: z.string().optional().describe('The text of a text file.'),
    base64: z.string().optional().describe('The bytes of any other file, in standard base64.'),
  }),
  annotations: READS,
  // A source file is read to be edited: let clients that cut long results keep one whole.
  meta: { 'anthropic/maxResultSizeChars': 500_000 },
  run: async ({ app: appSlug, path }, { env, actor }) => {
    const app = await appOf(env, actor, appSlug);
    const found = await readFile(env, actor.owner, app.id, path, BASE64_READ_BYTES);
    if (!found) throw new CoreError(404, 'not_found', `No file "${path}" in this app. get_app lists its files.`);
    const { entry, bytes, text } = found;
    if (!bytes)
      throw new CoreError(
        422,
        'invalid',
        `"${path}" is ${entry.size} bytes of ${entry.content_type}; get_app_file returns a file that is not text only up to ${MB(BASE64_READ_BYTES)}. Its blob (sha-256) is ${entry.blob}, which tells you whether it is the file you expect; to see it, open the preview_app URL and load /${path} there.`,
        { field: 'path', ...entry },
      );
    return ok({
      path,
      ...(text === undefined ? { base64: toBase64(bytes) } : { content: text }),
      blob: entry.blob,
      size: entry.size,
      content_type: entry.content_type,
    });
  },
});

const finding = z.object({ file: z.string(), line: z.number(), rule: z.string(), message: z.string() });

/** What a write says about the files it stored: the files are stored all the same. Kept short: two tools carry it in the tool list. */
export const findingsOutput = z
  .object({
    breaks: z.array(finding).describe('What stops a page working.'),
    notes: z.array(finding).describe('What the page loses, and files too big for a phone or to check.'),
    cut: z.number().describe('Findings left out: at most 10 a file and 50 in all.'),
  })
  .describe('What is wrong with the files just written, which are stored all the same. Empty: nothing found.');

/** The findings of the files a write stored, against the draft's whole file list, so a reference to a file written earlier is found. */
export const findingsOf = (env: Env, written: WrittenFile[], app: AppDetail): Promise<Findings> => checkDraft(env, written, app.files, LIBRARY_INDEX, RETIRING);

tool({
  name: 'write_app_files',
  title: 'Write app files',
  description:
    'Write files to an app\'s draft: upload whole files, delete files, or change part of a text file with "edits". A draft is started from the live version if there is none. Needs no approval: nobody sees a draft until publish_app. Nothing is written if any file or edit is refused. Answers "findings": "breaks" will stop the page working (syntax errors, missing paths, bare imports, what the host\'s policy refuses): fix them before preview_app; "notes" are files over 5 MB, what the page loses, or what was too big to check. The files are stored all the same. The file "script.js" at the root is the app\'s server script and is never served to the browser.',
  input: z.strictObject({
    app: slug,
    files: z
      .record(
        z.string(),
        z.union([
          z.string(),
          z.strictObject({
            base64: z.string().describe("The file's bytes in standard base64, with no data: URL prefix."),
            sha256: z.string().optional().describe('Lower-case hex sha-256 of the bytes: if they differ, the call is refused.'),
          }),
          z.null(),
        ]),
      )
      .optional()
      .describe(
        `Draft files by path (for example "index.html", "img/logo.png"): the file's full text as a string, {"base64": "...", "sha256": "..."} (sha256 optional) for a file that is not text (an image, a font, wasm), or null to delete it. Paths you do not name are kept. Any file type; the content type comes from the extension. At most ${MB(LIMITS.file_bytes)} per file, and ${MB(LIMITS.version_bytes)} and ${LIMITS.version_files} files for a version; one call's whole request is at most 4 MB, which is about 3 MB of bytes once they are base64, so send large files one to a call. A path is letters, digits, ".", "_", "-", "@" and "+" in segments joined by "/".`,
      ),
    edits: z
      .array(
        z.strictObject({
          path: z.string().describe('The file to edit.'),
          old_string: z.string().min(1).describe('Text that occurs exactly once in the file.'),
          new_string: z.string().describe('What replaces it; empty deletes it.'),
        }),
      )
      .optional()
      .describe(
        'Small changes to text files already in the draft (or live version): in "path", replace "old_string" with "new_string". old_string must occur exactly once, so include enough surrounding text; get_app_file returns the current text. Edits to one path apply in order. A path may not be in both "files" and "edits".',
      ),
    note: z.string().max(200).optional().describe('A short note on this draft, shown in the version history.'),
  }),
  output: z.looseObject({ app: appShort, findings: findingsOutput }),
  chatgpt: { output: z.looseObject({ app: appShortWithoutGit, findings: findingsOutput }) },
  // Sending the same files again leaves the same draft, and the same edit a second time changes nothing (it no longer matches).
  annotations: { ...CHANGES, idempotentHint: true },
  run: async ({ app: appSlug, files, edits, note }, { env, actor }) => {
    if (!files && !edits) throw new CoreError(400, 'bad_request', 'write_app_files needs "files" or "edits".');
    const app = await appOf(env, actor, appSlug);
    const whole = await decoded(files);
    // Calls sent together may edit one file: the one that lands second makes its edits again on what the first left.
    const write = async (tries: number): ReturnType<typeof writeFiles> => {
      const { out, from } = await edited(env, actor.owner, app.id, files, edits);
      return writeFiles(env, actor, app.id, { ...whole, ...out }, note, from).catch((error) => {
        if (tries > 1 && edits && error instanceof CoreError && error.code === 'conflict') return write(tries - 1);
        throw error;
      });
    };
    const { written, ...stored } = await write(EDIT_TRIES);
    return ok({ app: appShortView(stored, !throughChatGPT()), findings: await findingsOf(env, written, stored) });
  },
});

tool({
  name: 'preview_app',
  title: 'Preview a draft',
  description:
    "Get a private link to an app's draft, to look at before publishing. The link opens once, in one browser, which then keeps the preview for an hour; its records are a scratch, copied from the app's or empty, so nothing done in it changes the app's records. Refused when the app has no draft.",
  input: z.strictObject({
    app: slug,
    records: z
      .enum(['copy', 'empty'])
      .optional()
      .describe("Start the preview's records again: from a copy of the app's records, or with none. Leave it out to keep them as they are."),
  }),
  output: z.looseObject({
    url: z.string().describe('Open it in a browser you control. It carries the access, so it is not for the user.'),
    expires_in_seconds: z.number().int(),
    records: z
      .strictObject({
        from: z.enum(['copy', 'empty']).describe("What the scratch was started from: a copy of the app's records, or none."),
        records: z.number().int().describe('How many records the start took into the scratch. At most the scratch limit, so it can be fewer than of.'),
        of: z.number().int().describe('How many records the app had when the scratch started.'),
        started: z.number().int().describe('When the scratch started, in milliseconds since the epoch.'),
      })
      .describe("The preview's own records, which the preview reads and writes in place of the app's."),
    message: z.string(),
  }),
  // It mints an access link each time and may start the scratch again; it never touches the app's records.
  annotations: { ...ADDS, idempotentHint: true },
  run: async ({ app: appSlug, records: from }, { env, actor }) => {
    const app = await appOf(env, actor, appSlug);
    if (app.draft_version === null)
      throw new CoreError(409, 'conflict', 'This app has no draft to preview. Upload files with write_app_files first; that starts a draft.');
    const state = from ? await scratch.start(env, actor, app.id, from) : await scratch.state(env, actor, app.id);
    const token = await auth.issueAppToken(env, {
      owner: actor.owner,
      appId: app.id,
      type: 'preview',
      actorId: actor.id,
      actorName: actor.name,
      ttlMs: PREVIEW_TTL_MS,
    });
    return ok({
      url: `${originOf(appHost(env, app.slug, await users.usernameOf(env, actor.owner), true))}/?t=${token}`,
      expires_in_seconds: PREVIEW_TTL_MS / 1000,
      records: state,
      message:
        "Open this URL in your own browser (a browser tool or headless browser you control; do not send it to the user). It opens once: that browser keeps the preview for an hour, and another browser needs a new link. The preview has its own records, a scratch, copied from the app's or empty (see records): nothing done in the preview changes the app's records. Call preview_app with records 'copy' or 'empty' to start it again. put_app_records with preview: true fills it with sample records. Look at the page, try the app, and check the console for errors. Then fix what you find with write_app_files and call preview_app again. Publish only once you have seen it work.",
    });
  },
});

// ---- changes that wait for the owner ---------------------------------------------------

tool({
  name: 'create_app',
  title: 'Create an app',
  description: `Create a new app: its name, icon, colour, the kinds of record it stores, what the installed app may do with them (grants), its routines and, with a script, what that script may do (script_grants). Give script_grants here, not later with change_script_grants: the user approves the whole app on one page. No files but a layer's starter: write_app_files uploads them. Settle these with the user first, as the guide's "Deciding the app with the user" says: a kind only grows, each later change to the name, description, icon, colour or shortcuts is another approval, and the slug never changes. In grants, camera, microphone and location are false unless given; the user approves them under a switch of their own, and the browser asks too. Safari on iPhone and the Handroll iPhone app have limits: read the guide's part browser before you promise one. ${NEEDS_APPROVAL}`,
  input: z.strictObject({
    slug: z
      .string()
      .describe(
        "Lowercase letters and digits only, with no hyphens, starting with a letter, 2 to 31 characters. Becomes the app's hostname, so it cannot change later.",
      ),
    name: appName,
    about: appAbout.optional(),
    shortcuts: appShortcuts.optional(),
    icon: appIcon,
    accent: appAccent,
    kinds: z.array(kindDef).describe('The kinds of record this app stores; [] if none.'),
    grants: appGrants,
    brief: appBrief.optional().describe(`${appBrief.description} Send what you settled with the user, so the next agent reads it.`),
    routines: routinesInput.optional(),
    // Its fields are documented once, on change_script_grants: the list of tools has a budget, and core checks the set.
    script_grants: z
      .record(z.string(), z.unknown())
      .optional()
      .describe(
        "What the app's script.js may do, exactly as change_script_grants's script_grants: approved with the app, on the same page. Leave it out when the app has no script.",
      ),
    layers: z.array(z.string()).optional().describe('Layers, such as "games": modules, a guide and checks. The draft starts from the first one\'s starter.'),
    reason,
  }),
  output: gatedOutput,
  annotations: ADDS,
  run: async ({ reason, routines, script_grants, layers, ...input }, call) => {
    // Names become pins here, at the newest version, with the first layer's starter: core never reads the layers.
    const built = layers?.length ? resolveLayers(layers) : undefined;
    return gated(call, () =>
      apps.create(
        call.env,
        call.actor,
        { ...input, ...built, ...(routines && { routines }), ...(script_grants && { script_grants: script_grants as ScriptGrants }) },
        reason,
      ),
    );
  },
});

const PUBLISH = `Make the draft live, or with "version" an earlier version again. A draft that does not start when Handroll opens it is refused, or with "anyway" waits for the user. A first version that starts goes live at once: the user approved the app. Every later one: ${NEEDS_APPROVAL} A new script.js with a "hosts" grant always waits, a first version too. The user sees every change. Change the draft and ask again.`;

tool({
  name: 'publish_app',
  title: 'Publish an app',
  description: `${PUBLISH} A draft with a git push that git_sync has not taken in is refused.`,
  chatgpt: { description: PUBLISH },
  input: z.strictObject({
    app: slug,
    version: z.number().int().optional().describe('An earlier version number from get_app\'s "versions". Leave it out for the draft.'),
    brief: appBrief
      .optional()
      .describe(
        "The whole brief, whenever what the app is for, does or leaves out has changed: it goes live with the version. To correct it alone, send it with the live version's number, or with no version when the app has no draft.",
      ),
    anyway: z.boolean().optional().describe('If it does not start and the user wants it so.'),
    reason,
  }),
  output: gatedOutput.extend({ check: z.string().optional().describe('Whether the draft was opened and started.') }),
  annotations: CHANGES,
  run: async ({ app: appSlug, version, brief, anyway, reason }, call) =>
    gated(call, async () => {
      const { env, actor } = call;
      const app = await appOf(env, actor, appSlug);
      const draft = app.draft_version;
      // A brief sent alone goes through the same call and makes no version live.
      const said = (g: Gated<AppDetail>) => ({ ...g, published: g.status === 'applied' && g.value.live_version !== app.live_version });
      // Every version but the draft was live once, and a person may need it back in a hurry: only the draft is checked.
      if (draft === null || (version ?? draft) !== draft) return said(await apps.publish(env, actor, app.id, version, reason, brief));
      const found = await publishCheck(env, actor, { ...app, draft_version: draft }, LIBRARY_INDEX);
      const { files, failed, unknown, pictures } = found;
      if (failed.length && !anyway) throw didNotStart(app.name, draft, found);
      const result = await apps.publish(env, actor, app.id, draft, reason, brief, { files, ...(failed.length && { failed }) });
      return {
        ...said(result),
        check: [unknown ?? `Handroll checked this version and it ${failed.length ? 'did not start' : 'started'}.`, ...pictures].join(' '),
      };
    }),
});

tool({
  name: 'change_app_kinds',
  title: 'Change what an app stores',
  description: `Add kinds of record to an app, or add optional fields to a kind it has. A change must be additive: one that would invalidate existing records is refused, with the reason. ${NEEDS_APPROVAL}`,
  input: z.strictObject({
    app: slug,
    kinds: z.array(kindDef).min(1).describe('The full new definition of each kind you are adding or changing. Kinds you do not name are kept.'),
    grants: z
      .strictObject({ records: recordGrants })
      .optional()
      .describe(
        'For kinds this call adds only: what the installed app may do with each, {"records": {"<kind>": "read" or "write"}}. It is approved together with the kinds. Access to kinds that already exist is changed with change_app_grants.',
      ),
    reason,
  }),
  output: gatedOutput,
  annotations: ADDS,
  run: async ({ app, kinds, grants, reason }, call) =>
    gated(call, async () => apps.changeKinds(call.env, call.actor, (await appOf(call.env, call.actor, app)).id, kinds, reason, grants?.records)),
});

tool({
  name: 'change_app_grants',
  title: 'Change what the installed app may do',
  description:
    'Set what the installed app (the app\'s own pages) may do: its access to each kind of record, whether it appears in the device\'s share sheet, and whether it may ask for the camera, the microphone or the location. The set is whole: a kind you leave out loses its access, and share_target, camera, microphone and location left out are false, and a widget left out is taken away, so start from the "grants" get_app returns. Adding anything (access to a kind, "write" where it had "read", share_target, camera, microphone, location) needs the user\'s approval by default: until they approve, the result is "pending" and nothing has changed. A widget, which is on trial and only for a user who asks for one, always waits. Camera, microphone and location have a switch of their own, so they can wait when nothing else does, and the browser asks as well. Safari on iPhone and the Handroll iPhone app have limits: read the guide\'s part browser before you promise one. A change that only removes applies at once.',
  input: z.strictObject({ app: slug, grants: appGrants, reason }),
  output: gatedOutput,
  annotations: CHANGES,
  run: async ({ app, grants, reason }, call) =>
    gated(call, async () => apps.changeGrants(call.env, call.actor, (await appOf(call.env, call.actor, app)).id, grants, reason)),
});

tool({
  name: 'change_app_identity',
  title: 'Rename or restyle an app',
  description: `Change an app's name, its sentence on what it does, its icon, its accent colour or its long-press shortcuts: what it is called and how it looks. The slug and address never change. ${NEEDS_APPROVAL}`,
  input: z.strictObject({
    app: slug,
    name: appName.optional(),
    about: z.string().optional().describe("What it does, written as create_app's about. Empty removes it."),
    icon: z.string().optional().describe("SVG source, within create_app's limits."),
    accent: appAccent.optional(),
    shortcuts: appShortcuts.optional().describe("The whole list, written as create_app's: [] removes them."),
    reason,
  }),
  output: gatedOutput,
  annotations: CHANGES,
  run: async ({ app, name, about, icon, accent, shortcuts, reason }, call) => {
    if (name === undefined && about === undefined && icon === undefined && accent === undefined && shortcuts === undefined)
      throw new CoreError(400, 'bad_request', 'change_app_identity needs "name", "about", "icon", "accent" or "shortcuts".');
    return gated(call, async () =>
      apps.changeIdentity(call.env, call.actor, (await appOf(call.env, call.actor, app)).id, { name, about, icon, accent, shortcuts }, reason),
    );
  },
});

// ---- approvals -------------------------------------------------------------------

tool({
  name: 'get_approval',
  title: 'Check an approval',
  description: "Check one of your requests for the user's approval: still pending, denied, or applied, with the app as it is now. Changes nothing.",
  input: z.strictObject({ approval_id: z.string().describe('The approval.id from a "pending" result, or from list_approvals.') }),
  output: gatedAsked,
  annotations: READS,
  run: async ({ approval_id }, { env, actor, ctx }) => {
    const follows = followsTasks(ctx);
    const { actor: now, approval } = follows ? { actor, approval: await approvals.get(env, actor, approval_id) } : await awaited(env, actor, approval_id);
    const result = await settled(env, now, approval, follows);
    // What was asked for is part of this answer, and of no other: here the agent has asked what the request was.
    return ok('approval' in result ? { ...result, approval: { ...result.approval, payload: approval.payload } } : result);
  },
});

tool({
  name: 'list_approvals',
  title: 'List approvals',
  description: "List your requests for the user's approval, newest first: the ones still waiting unless you ask for another status. Changes nothing.",
  input: z.strictObject({
    status: z.enum(['pending', 'approved', 'denied']).optional().describe('Which requests to list. Default "pending".'),
    limit: z.number().int().min(1).max(100).optional().describe('Most requests to return. Default 20.'),
  }),
  output: approvalList,
  annotations: READS,
  run: async ({ status = 'pending', limit = 20 }, { env, actor }) =>
    ok({ approvals: (await approvals.list(env, actor, status)).slice(0, limit).map(approvalShort) }),
});
