# Records and data architecture

Dec 13, 2026

What a record is, how a write happens, and where Handroll keeps everything. The SQL is in `migrations/`, the shared types in `src/contract.ts`, the record logic in `src/core/records.ts`. Every record read and write runs in `src/core`. Design: [architecture](architecture.md); what an app may do with its data: [the app guide](../client/guide/core.md).

## The model

An **owner** has **apps**. Each app has **kinds**, each a JSON Schema for one type of **record**. A record belongs to one app and one kind; its content is a JSON object in one column. Every change to a record is also a row in **events**, in the same transaction: that gives undo, the activity feed and script triggers. Nothing reads across apps. An app's **routines** describe work an agent keeps doing for it; Handroll stores them and runs nothing.

## A record

As every layer returns it (`RecordView`):

```json
{
  "id": "0b6f6c1e-5a61-4d0a-9c36-2d9b6a6f1f0e",
  "kind": "bookmark",
  "data": { "title": "Example", "url": "https://example.com" },
  "version": 3,
  "created": 1796000000000,
  "updated": 1796000400000,
  "deleted": null
}
```

| Field | Is |
|---|---|
| `id` | A UUID, unique across Handroll. A caller may supply one on create; one already used is refused without saying whose |
| `kind` | One of the app's kinds |
| `data` | A JSON object that fits the kind's schema, at most 256 kB |
| `version` | Starts at 1, rises with every edit, delete, restore or undo |
| `created`, `updated` | Unix milliseconds |
| `deleted` | `null`, or when it went to the trash |

Lists are ordered by `updated` descending, then `id`. A list cursor is that pair, so paging is not a snapshot: a record changed mid-pass moves to the front and is never listed twice.

## Kinds

| Field | Rule |
|---|---|
| `name` | `^[a-z][a-z0-9_]{0,30}$`, unique within the app |
| `schema` | JSON Schema (draft 2020-12), `"type": "object"`. Must compile. A `pattern` longer than 256 characters or with a nested repeat (`(a+)+`) is refused (`src/core/redos.ts`) |
| `search_fields` | Top-level string or string-array properties to search. Default: all but file fields. `[]` searches nothing |

**Validation is strict.** Unknown top-level fields are refused whatever `additionalProperties` says. A failure is a 422 `invalid` naming the field and carrying the schema.

**Schema changes are additive only.** A kind can gain a new optional property and nothing else. `breakingChange` in `src/core/apps.ts` refuses with 422 `breaking_schema` a removed or changed property, a newly `required` one, a file field added to or dropped from an existing property, or a changed keyword other than `properties`, `required`, `title` and `description`. So every stored record stays valid, no data migration exists, and a write queued offline stays valid when it lands.

## The write path

Every write is one D1 batch, one transaction. The offline queue and retries: [architecture](architecture.md#records-api).

| Step | Detail |
|---|---|
| Scope | Decided in core from the actor. See "Who can touch what" |
| Validate | Each record against its kind. A batch of up to 100 is all or nothing |
| Version | An edit or delete names the version it read. A guard after the `UPDATE` raises unless exactly one row changed, rolling back the batch; the caller gets 409 `stale` with the current record. No merge |
| Search | The record's `records_fts` row is replaced. A trashed record has none |
| Event | One `events` row per record, with the whole record before and after |
| Quotas | Guards on `record_totals`: at most 20,000 live records and 50 MB of their data per owner (`LIMITS.user_records`, `LIMITS.user_record_bytes`) |
| History cap | The bytes of `before` and `after` count against the owner's 100 MB a UTC day (`LIMITS.user_history_bytes_per_day`, `src/core/history.ts`). Past it, writes are 429 `rate_limited` until midnight UTC, for every actor. The owner's own undo is counted but never refused |
| Idempotency | A key is scoped to owner, app, operation and actor, kept 90 days. A repeat returns the first result |
| Trigger | After commit, the app's new events go to its script in the background. A script's own writes do not trigger it |

| Operation | Does | Who |
|---|---|---|
| Delete | Soft: sets `deleted`, bumps `version`, drops the search row. One record at a time | Anyone who may write the kind |
| Undo | Reverses one event with a new write. Refused with 409 if the record changed since or the event was already undone. The two events link (`undoes`, `undone_by`) | Anyone who may write the kind, except a script |
| Undo a run | Reverses every write of one script run, newest first, all or none | The owner or an agent |
| Purge | Deletes a trashed record's row and blanks `before` and `after` on its events, which keep who and when | The owner, from the super app's trash |

**Search** is FTS5 within one app over the kind's `search_fields`: top-level strings and strings in top-level string arrays, not text inside arrays of objects. Each query term is quoted, so FTS syntax is literal; the last term matches as a prefix. Best match first, 50 results, up to 200 on request.

## Events

`events` is append-only: the activity feed (`/settings/history`), undo, and the outbox for script triggers.

| Column | Holds |
|---|---|
| `id` | A rising integer; a script's cursor is the last id handed to it |
| `owner`, `app_id` | Whose, and which app (`NULL` for none) |
| `actor_type`, `actor_id`, `actor_name` | Who: `session`, `agent`, `app`, `preview` or `script` |
| `action`, `record_id`, `kind` | What, below |
| `before`, `after` | The whole record either side, or what changed for an app-level event |
| `undoes`, `undone_by` | Undo links |
| `run_id` | The script run it belongs to |

| Group | Actions |
|---|---|
| Records | `record.create`, `record.update`, `record.delete`, `record.restore`, `record.purge` |
| Apps | `app.create`, `app.update` (draft files), `app.publish`, `app.remove`, `identity.change`, `kind.change`, `grants.change`, `app.notify` (counted for the 20-a-day notification limit), `app.notify_unreached` (one reached no device; written once until one is sent) |
| Routines | `routine.change`, `routine.claim` |
| Scripts | `script.change`, `script.run` (one per run that wrote, notified or failed), `script.pause`, `script.resume` |

**Retention.** The five-minute cron (`history.prune`) deletes record and `script.run` events older than 90 days (`LIMITS.history_days`), 500 a tick. It keeps a `record.delete` that was not undone, so the trash can be restored, and every other app and script event. The same tick prunes script runs (keeping each app's newest ten), `egress_log` rows and idempotency keys past the same age.

## Who can touch what

Every call arrives as an `Actor`. Core narrows it again, so a mistake in a route or tool cannot widen access.

| Actor | Is | Records |
|---|---|---|
| `session` | The owner, signed in with a passkey | All; the only one who may purge, approve, remove an app or save a key |
| `agent` | A connected agent, by OAuth grant | All kinds of the one app a call names |
| `app` | An installed app, by installed-app token | Per kind, by the app's `grants.records`: `read`, `write`, or none |
| `preview` | A preview link, acting as the agent that asked, for an hour | All kinds of its app's scratch, none of its records |
| `script` | An app's script, during one run | Per kind, by `script_grants.records`; writes only while its run is in `runs_in_flight` |

Every table of personal data carries an `owner` or hangs off a row that does, and every query filters on it. The cron's sweeps and the day's browser count are named crossings that read across owners (`src/core/db.ts`).

## Where things are stored

| Store | Holds |
|---|---|
| D1 (`DB`) | Every table below |
| R2 (`FILES`), `blobs/<sha-256>` | App file bytes, stored once and shared by every version and app with the same content; deleted by the cron 31 days after no file names them, past the 30 days a D1 restore reaches |
| R2 (`FILES`), `att/<owner>/<id>` | Files on records, one object each, never shared |
| Workers KV (`OAUTH_KV`) | Agent OAuth grants and tokens |
| Cache API | App files as served, and drawn PNG icons |
| Cloudflare Artifacts (`REPOS`) | With `ARTIFACTS` on: one git repo per app, each version a commit on `main`. A mirror; `app_files` and R2 stay what is served. Off in a deploy from the template |
| The device | Per app origin: the app's files, cached reads, the last 200 record files read, queued writes and uploads (IndexedDB, up to 7 days), refused writes not yet shown, a pending share, the installed-app token (cookie, 400 days) |
| Analytics Engine (`COUNTERS`, optional) | Product counts: event, owner id, app id, and a sign-up's `ref` label, a device's platform or a connected agent's kind; `blob6`, `blob7`: the week-one answer. Nothing an app holds |
| Worker secrets | `SETUP_SECRET`, the VAPID pair, `SECRETS_KEY`, and when used `TURNSTILE_SECRET` and `REVIEW_CODE` |

**What leaves Handroll:** Web Push to the push services of Google, Mozilla, Apple and Microsoft only; a script's AI request to Workers AI; a script's `fetch` to hosts the owner approved; a connection's token requests to the service connected; the read of an agent's client metadata document; Turnstile's check when open sign-up is on; and, with `ARTIFACTS` on, git pushes. Nothing else.

## Table reference

Times are Unix milliseconds. Tokens and codes are stored as their sha-256.

### Identity and access

| Table | One row per | Notable columns |
|---|---|---|
| `users` | Owner | `username` (unique; the `<user>` in app hosts), `admin`, `suspended`, `invited_by`, `recovery_hash`, `terms`, `joined_via`, `removed` (row stays, so the name stays taken), `week_one_asked` (week-one card answered or dismissed) |
| `passkeys` | Passkey | `public_key`, `counter`, `name` |
| `challenges` | WebAuthn challenge | `purpose`, `expires` |
| `sessions` | Super app session | `token_hash`, `passkey_id` (removing it ends the session), `expires` |
| `invites` | Single-use admin link | `kind` (`join`, `recover`), `owner`, `note`, `expires`, `used`, `revoked` |
| `signup` | The one open sign-up row | `open`, `daily_cap`. Starts closed |
| `grant_codes` | One-time code of an app's sign-in | `app_id`, `actor_id`, `state_hash`, `path`, `expires` (60 s) |
| `settings` | Owner | `gates` (`create_app`, `change_kinds`, `change_grants`, `publish`), `preferences` (at most 1,500 characters) |
| `agents` | Connected agent | `name`, `client_id`, `grant_id` (grant in KV), `redirect_uri`, `revoked` |
| `app_tokens` | Installed-app or preview token | `type`, `app_id`, `actor_id`, `expires`, `revoked`. A preview token is revoked on first open, which mints the browser its own |
| `approvals` | Gated request | `type`, `payload` (the exact change), `reason`, `status`, `result`. An MCP task for a gated call is this row (`apr-<id>`) |

### Apps and their files

| Table | One row per | Notable columns |
|---|---|---|
| `apps` | App | `slug` (unique among the owner's live apps; never changes), `name`, `about` (at most 160 characters), `brief` (`AppBrief` as JSON, or null: what the app is for, kept from the app's own pages), `icon` (SVG), `accent`, `shortcuts` (up to four), `grants` (`AppGrants`), `live_version`, `draft_version`, `deleted` (soft; frees the slug) |
| `app_versions` | Version | `version`, `note`, `created_by`, `published`, `commit` |
| `app_files` | File of a version | `path`, `blob` (sha-256 in R2), `size`, `content_type`, `git` |
| `routines` | Routine | `name` (unique in the app), `does`, `cadence` (`{cron, tz}` or null), `reads`, `writes`, `needs`, `instructions`, `agent_id` (no foreign key) |
| `copies` | Single-use "give a copy" link | `app_id`, `version`, `expires`, `used`, `revoked`. Copies files and kinds, never records |
| `app_repos` | App with a git repo | `name`, `error`, `failed`, `attempts`, `retry_at` |

**Versions.** A version is a row in `app_versions` and a manifest in `app_files`; bytes go to R2 before the batch that names them, after the file quota is checked on their declared sizes. `draft_version` and `live_version` are pointers: publishing and rollback move `live_version`, and no file is copied. A publish approval is pinned to its manifest and, with git on, its commit. With `ARTIFACTS` on, each version is also a commit whose tree is exactly the manifest; a failed commit is retried by the cron and never blocks the version.

### Records

| Table | One row per | Notable columns |
|---|---|---|
| `kinds` | Kind | `name`, `schema`, `search_fields`, `file_fields` |
| `records` | Record | `id`, `owner`, `app_id`, `kind`, `data`, `version`, `created`, `updated`, `deleted` |
| `record_totals` | Owner with records | `records`, `bytes` of live records, kept by triggers on `records` so quota guards read one row. Derived, so not exported |
| `record_files` | File on a record | `id`, `app_id`, `kind`, `record_id` (null until claimed), `size`, `content_type`, `sha256` and `stored` (null until in R2) |
| `file_removals` | R2 object to delete | `key`, `at`. No owner column, so it outlasts the account |
| `blob_marks` | App-file blob that may be named by no file | `blob`, `at`, `claimed`, `size`, `found`. No owner column: one blob can be shared by several owners |
| `blob_sweep` | The sweep's one row | `cursor` and `passes` of its pass over the bucket, which starts again at the end; `paused` = 1 stops the pass and every delete |
| `records_fts` | Searchable record (FTS5) | `record_id`, `app_id`, `kind`, `text` |
| `idempotency` | Keyed write | `key`, `response`. Not exported |
| `events` | Change | See Events |
| `scratches` | App with a scratch | `source` (`copy` or `empty`), `records` copied, `of` the app had, `touched`, `written` (bytes) |
| `scratch_records` | Scratch record | As `records`, keyed by `app_id` and `id` |
| `scratch_records_fts` | Searchable scratch record (FTS5) | As `records_fts` |
| `scratch_events` | Change in a scratch | As `events`; ids start at 1,000,000,000,000, so none is an app event's |
| `scratch_idempotency` | Keyed write in a scratch | As `idempotency` |

**A scratch** is what a preview reads and writes instead of `records`, which answer a preview 404 (`src/core/scratch.ts`). It starts as a copy of the app's newest 2,000 records up to 5 MB, or empty, and takes 10 MB of writes (413 `scratch_full`). A publish or 7 unused days delete it. No export holds it; a move between stores would drop it.

### Scripts and connectors

| Table | One row per | Notable columns |
|---|---|---|
| `scripts` | App with a script | `grants`, `cursor`, `delivering_until` (lease), `next_run`, `failures`, `paused` |
| `script_runs` | Run | `version`, `trigger` (`scheduled`, `records`, `manual`), `dry_run`, `ok`, `error`, `logs`, `usage`, `ms` |
| `runs_in_flight` | Run writing now | `run_id`, `app_id`, `until` |
| `app_errors` | One error an app's pages met | `version`, `message` (cut), `at` (`path:line:column`), `count`, `first`, `last`. At most `LIMITS.app_errors` an app |
| `usage` | App, UTC day, counter | `counter`, `n`. `app_id` of `owner:<id>` counts per owner: `ai`, `notify`, `browser` (runs of `run_preview`), `history_bytes`, `stored_bytes`, and `stored:<blob>`, a blob counted in `stored_bytes` that day. `app_id` of `all` with `browser` counts everyone's runs, taken in one batch with the owner's through the crossing `browser.day`. An app's own use for `get_app` (`src/core/app-usage.ts`): `opened` (devices that day), `refused:<kind>:<code>:<field>`, `empty:<kind>`, `action:<name>`; at most `LIMITS.usage_counters` an app a day. The cron deletes rows older than `LIMITS.usage_days` |
| `connector_keys` | Saved key or OAuth connection | `name`, `host`, `header`, `scheme`, sealed value; OAuth and token-exchange fields |
| `oauth_flows` | Connection being set up | `state`, `verifier`, `expires`. Single use |
| `egress_log` | Outbound script request | `method`, `host`, `path`, `allowed`, `status` |

Connector values are sealed with AES-GCM under `SECRETS_KEY`, bound to owner, name, host and field, so a moved row does not decrypt. Only `Egress` unseals one, for its own host.

### Everything else

| Table | One row per | Notable columns |
|---|---|---|
| `push_subscriptions` | Subscribed browser | `app_id` (`NULL` is the super app), `endpoint` (unique; one held elsewhere is refused), `p256dh`, `auth`, `last_ok`, `failed` |
| `native_push_devices` | The iOS app on a device | `token` (unique; a new registration moves it), `session` (the `sessions.token_hash` it is sent to only while that session lives), `bundle_id`, `environment`, `last_ok`, `failed` |
| `requests` | Ask typed in an ask box | `app_id` (`NULL` for a new app), `text` |
| `feedback` | Note from an agent | `type`, `message`, `status` |
| `tester_feedback` | Note from the super app's feedback box | `app_id`, `text`, `device`, `status` |
| `waitlist` | Address left on a landing page waitlist | `email` |

## Files on records

The `record_files` row is the truth about what exists; the R2 object at `att/<owner>/<id>` is only bytes (`src/core/files.ts`). The HTTP side is in [architecture](architecture.md#files-on-records).

- **Put.** The row is written first, with its declared size, in a batch ending with the 500 MB account quota guard (every app, trashed records included). The bytes then stream to R2 and the row is marked `stored`. The same id with the same bytes answers the row; other bytes, app or kind is a 409.
- **Claim.** A record write naming a file in a file field sets its `record_id` in the same batch. The file must be stored, of this owner, app and kind, and on no other record, else 422 `invalid`. A record names at most 20 files.
- **Sweep.** The five-minute cron removes unclaimed rows never stored after an hour or older than 8 days, queuing `file_removals`, then deletes queued objects from R2. A claimed file is never swept.
- **Purge** of a record, or removing the account, deletes the file rows and queues their removals in the same batch. Trashing keeps them, so undo brings files back.
- **Export** (`GET /s/export`) includes every stored file of each app's records, trashed too, as base64.

## Limits and known edges

- **One database** for every owner; bindings are fixed at deploy.
- **Search rows** are deleted by `record_id`, a scan of the FTS table: slow past about 100,000 rows.
- **No links between records**, no cross-app reads, no live sync. A reference is an id in data.
- **Files are not deduplicated**: the same photo on two records is kept and counted twice, so deleting one deletes its bytes. A script cannot read or upload a file.
- **History is bounded per day and by age, not in total**: up to 100 MB a day for 90 days, about 9 GB per account.
- **Migrations only add**, and change rows only once the previous Worker no longer needs the old form: a deploy applies migrations before the new Worker goes live, and a failed release rolls back to a Worker that must still run on the new schema.
