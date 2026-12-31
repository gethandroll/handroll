# Records and data architecture

SQL is in `migrations/`, types in `src/contract.ts`, record logic in `src/core/records.ts`. Design: [architecture](architecture.md); what an app may do with its data: [the app guide](../client/guide/core.md).

## The model

An **owner** has **apps**. Each app has **kinds**, each a JSON Schema for one type of **record**. A record belongs to one app and kind; its content is one JSON column. Every change to a record is also a row in **events**. Nothing reads across apps.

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

Lists order by `updated` descending, then `id`: a cursor's pair. A page ends at `limit` or 4 MB. No snapshot: a record changed mid-pass moves first, never listed twice.

## Kinds

| Field | Rule |
|---|---|
| `name` | `^[a-z][a-z0-9_]{0,30}$`, unique within the app |
| `schema` | JSON Schema (draft 2020-12), `"type": "object"`. Must compile. A `pattern` runs on RE2JS (`src/core/patterns.ts`): no lookaround or backreferences. `get_app` lists refused stored rules in `rules_not_applied` |
| `search_fields` | Top-level string or string-array properties to search. Default: all but file fields. `[]` searches nothing |

**Validation is strict.** Unknown top-level fields are refused whatever `additionalProperties` says. A failure is a 422 `invalid` naming the field and carrying the schema.

**Schema changes are additive only.** A kind can gain a new optional property and nothing else. `breakingChange` in `src/core/apps.ts` refuses with 422 `breaking_schema` a removed or changed property, a newly `required` one, a file field added to or dropped from an existing property, or a changed keyword other than `properties`, `required`, `title` and `description`. So stored records and writes queued offline stay valid, and no data migration exists.

## The write path

Every write is one D1 batch, one transaction. The offline queue and retries: [architecture](architecture.md#records-api).

| Step | Detail |
|---|---|
| Scope | [Decided in core](#who-can-touch-what) from the actor |
| Validate | Each record against its kind. A batch (100 records, 4 MB; 2 MB keyed) is all or nothing |
| Version | An edit or delete names the version it read. A guard after the `UPDATE` rolls the batch back unless exactly one row changed: 409 `stale` with the current record. No merge |
| Search | The record's `records_fts` row is replaced. A trashed or wordless record has none |
| Event | One `events` row per record, with the whole record before and after |
| Quotas | Guards on `record_totals`: at most 20,000 live records and 50 MB of their data per owner (`LIMITS.user_records`, `LIMITS.user_record_bytes`) |
| History cap | The bytes of `before` and `after` count against the owner's 100 MB a UTC day (`LIMITS.user_history_bytes_per_day`, `src/core/history.ts`). Past it, writes are 429 `rate_limited` until midnight UTC, but not the owner's undo. `NEW_ACCOUNT` is less |
| Idempotency | A key is scoped to owner, app, operation and actor, kept 90 days. A repeat returns the first result |
| Trigger | After commit, the app's new events go to its script in the background. A script's own writes do not trigger it |

| Operation | Does | Who |
|---|---|---|
| Delete | Soft: sets `deleted`, bumps `version`, drops the search row. One record at a time | Anyone who may write the kind |
| Undo | Reverses one event with a new write. 409 if the record changed since or the event was already undone. The two events link (`undoes`, `undone_by`) | Anyone who may write the kind, except a script; a member, only their own change |
| Undo a run | Reverses a script run's or agent call's writes, all or none | The owner or an agent |
| Purge | Deletes a trashed record's row and any scratch copy, and blanks its data in events, which keep who and when, and `idempotency` | The owner, from the super app's trash |

**Search** is FTS5 within one app over the kind's `search_fields`: top-level strings and strings in top-level string arrays, not text inside arrays of objects. Each query term is quoted, so FTS syntax is literal; the last term matches as a prefix. Best match first, 50 results, up to 200 on request.

## Events

`events` is append-only: the activity feed (`/settings/history`), undo, the outbox for script triggers.

| Column | Holds |
|---|---|
| `id` | A rising integer; a script's cursor is the last id handed to it |
| `owner`, `app_id` | Whose, and which app (`NULL` for none) |
| `actor_type`, `actor_id`, `actor_name` | Who: `session`, `agent`, `app`, `preview` or `script` |
| `action`, `record_id`, `kind` | What, below |
| `before`, `after` | The whole record either side, or what changed for an app-level event |
| `undoes`, `undone_by` | Undo links |
| `run_id` | The script run, or agent's call of several records, it belongs to |

| Group | Actions |
|---|---|
| Records | `record.create`, `record.update`, `record.delete`, `record.restore`, `record.purge` |
| Apps | `app.create`, `app.update` (draft files), `app.publish`, `app.remove`, `identity.change`, `kind.change`, `grants.change`, `app.notify` (counted for the 20-a-day limit), `app.notify_unreached` (once until one is sent), `app.safety_notice` |
| Files | `file.import`: an agent's `import_pictures`, with every address |
| Routines | `routine.change`, `routine.claim`, `routine.release` |
| Scripts | `script.change`, `script.run` (one per run that wrote, notified or failed), `script.pause`, `script.resume` |

**Retention.** The five-minute cron (`history.prune`) deletes record, `file.import` and `script.run` events older than 90 days (`LIMITS.history_days`), 500 a tick. It keeps other events and a `record.delete` not undone. The tick prunes script runs (keeping each app's newest ten), `egress_log` rows and idempotency keys as old.

## Who can touch what

Core narrows every call's `Actor` again, so no mistaken route widens access.

| Actor | Is | Records |
|---|---|---|
| `session` | The owner, signed in with a passkey | All; the only one who may purge, approve, remove an app or save a key |
| `agent` | A connected agent, by OAuth grant | All kinds of the one app a call names; none while its `agent_records` is 0 |
| `app` | An installed app, by token; `member` names a holder who is not the owner. Or a widget, by key, held to its lines and one change | Per kind, by the app's `grants.records`: `read`, `write`, or none |
| `preview` | A preview link, acting as the asking agent, for an hour | All kinds of its app's scratch, none of its records |
| `script` | An app's script, during one run | Per kind, by `script_grants.records`; writes only while its run is in `runs_in_flight` |

Every table of personal data carries an `owner` or hangs off a row that does; every query filters on it. Reads across owners are named crossings (`Crossing` in `src/contract.ts`).

## Where things are stored

| Store | Holds |
|---|---|
| D1 (`DB`) | Every table below, reached only through `src/core/db.ts` |
| R2 (`FILES`), `blobs/<sha-256>` | App file bytes, stored once for every version and app with the same content; deleted by the cron 31 days after no file names them, past the 30 days a D1 restore reaches |
| R2 (`FILES`), `att/<owner>/<id>` | Files on records, never shared |
| Workers KV (`OAUTH_KV`) | OAuth clients, grants and tokens |
| Cache API | App files, drawn icons, an app's row (10 seconds) |
| Cloudflare Artifacts (`REPOS`) | With `ARTIFACTS` on: one git repo per app, each version a commit on `main`, retried by the cron. A mirror; `app_files` and R2 stay what is served. Off in a deploy from the template |
| The device | Per app origin: the app's files, cached reads, kinds read whole, the last 200 record files read, queued writes and uploads (IndexedDB, up to 7 days), dropped writes not yet shown, who is there, a pending share, the installed-app token (cookie, 400 days). Per widget: key and last lines, out of backups |
| Analytics Engine (`COUNTERS`, optional) | Product counts: event, owner id, app id, a sign-up's `ref` label, a device's platform, an agent's kind; `blob6`, `blob7`: the week-one answer, or tip and step. Nothing an app holds |
| Worker secrets | `SETUP_SECRET`, the VAPID pair, `SECRETS_KEY`, and when used `TURNSTILE_SECRET` and `REVIEW_CODE` |

**What leaves Handroll:** pushes to Google, Mozilla, Apple and Microsoft; a script's AI request to Workers AI; a script's `fetch` to hosts the owner approved; token requests to a connected service; an agent's client metadata and signing keys; pictures `import_pictures` fetches; Turnstile, with open sign-up on; a draft run in Browser Run; Stripe with `BILLING` on; git pushes with `ARTIFACTS` on. Nothing else.

## Table reference

Times are Unix milliseconds. Tokens and codes are stored as their sha-256.

### Identity and access

| Table | One row per | Notable columns |
|---|---|---|
| `users` | Owner | `username` (unique; the `<user>` in app hosts), `admin`, `suspended`, `invited_by`, `recovery_hash`, `terms` (accepted or told of), `joined_via`, `removed` (row stays, name taken), `week_one_asked`, `try_pages` |
| `passkeys` | Passkey | `public_key`, `counter`, `name` |
| `challenges` | WebAuthn challenge | `purpose`, `expires` |
| `sessions` | Super app session | `token_hash`, `passkey_id` (removing it ends the session), `expires` |
| `invites` | Single-use link, an admin's or app's | `kind` (`join`, `recover`, `share`), `owner`, `app_id`, `note`, `expires`, `used`, `revoked` |
| `members` | Person in another's app | `app_id`, `owner` (the app's), `member`, `joined`, `ended`. `member` on a token, code or subscription: who holds it, null for the owner |
| `signup` | The one open sign-up row | `open`, `spots`. Starts closed |
| `grant_codes` | One-time app sign-in code | `app_id`, `actor_id`, `state_hash`, `path`, `expires` (60 s) |
| `settings` | Owner | `gates` (`create_app`, `change_kinds`, `change_grants`, `sensitive_grants`, `publish`), `preferences`, `tips` (`{}` from day 32) |
| `agents` | Connected agent | `name`, `client_id`, `grant_id` (grant in KV), `redirect_uri`, `revoked`, `limited` |
| `agent_apps` | App a limited agent reaches | `agent_id`, `app_id` |
| `app_tokens` | Installed-app, preview or repo token, widget's key or its one-time code | `type`, `app_id`, `actor_id`, `expires`, `revoked`, `opened`, `phone` (hash of a widget's browser cookie). First open revokes a preview token and mints the browser its own |
| `approvals` | Gated request | `type`, `payload` (the exact change), `reason`, `status`, `result`. A gated call's MCP task is this row (`apr-<id>`) |

### Apps and their files

| Table | One row per | Notable columns |
|---|---|---|
| `apps` | App | `slug` (unique among the owner's live apps; never changes), `name`, `about`, `brief` (`AppBrief` JSON or null, hidden from its pages), `icon` (SVG), `accent`, `shortcuts` (up to four), `grants` (`AppGrants`), `live_version`, `draft_version`, `review_mode`, `agent_records`, `agents_kept_out`, `deleted` (soft; frees the slug) |
| `app_versions` | Version | `version`, `note`, `created_by`, `published`, `commit` |
| `app_files` | File of a version | `path`, `blob` (sha-256 in R2), `size`, `content_type`, `git` |
| `routines` | Routine | `name` (unique in the app), `does`, `cadence` (`{cron, tz}` or null), `reads`, `writes`, `needs`, `instructions`, `agent_id` (no foreign key), `seen`, `since`, `behind` (last visit, recount, sweep's mark) |
| `copies` | Single-use "give a copy" link | `app_id`, `version`, `expires`, `used`, `revoked`. Copies files and kinds, never records |
| `exported_apps` | App with an Android app | `package`, `upload_cert`, `store_certs`, `version`, `made`, `ended`. Never its key |
| `try_pages` | Try page | `page`, `live`, `ended` |
| `try_names` | Its name | `held_by`: an app |
| `app_repos` | App with a git repo | `name`, `error`, `failed`, `attempts`, `retry_at` |

**Versions.** A version is a row in `app_versions` and a manifest in `app_files`; bytes go to R2 before the batch that names them, after the file quota is checked on their declared sizes. `draft_version` and `live_version` are pointers: publishing and rollback move `live_version`, copying no file. A publish approval is pinned to its manifest and, with git on, its commit. A git commit that fails never blocks its version.

### Records

| Table | One row per | Notable columns |
|---|---|---|
| `kinds` | Kind | `name`, `schema`, `search_fields`, `file_fields` |
| `records` | Record | `id`, `owner`, `app_id`, `kind`, `data`, `version`, `created`, `updated`, `deleted`; `created_by`, `updated_by` (a member's id) |
| `record_totals` | Owner with records | `records`, `bytes` of live records, kept by triggers on `records` so quota guards read one row. Derived, so not exported |
| `record_files` | File on a record | `id`, `app_id`, `kind`, `record_id` (null until claimed), `size`, `content_type`, `sha256` and `stored` (null until in R2) |
| `file_removals` | R2 object to delete | `key`, `at`. No owner column, so it outlasts the account |
| `blob_marks` | App-file blob that may be named by no file | `blob`, `at`, `claimed`, `size`, `found`. No owner column: several owners can share a blob |
| `blob_libraries` | Page or script blob | `ids` of the libraries it names (null until read), `tried`. Made by a trigger, deleted with the blob. No owner column |
| `blob_sweep` | The sweep's one row | `cursor`, `passes`; `paused` = 1 stops it and every delete |
| `records_fts` | Searchable record (FTS5) | `record_id`, `app_id`, `kind`, `text` |
| `idempotency` | Keyed write | `key`, `response`. Not exported |
| `events` | Change | See Events |
| `scratches` | App with a scratch | `source` (`copy` or `empty`), `records` copied, `of` the app had, `touched`, `written` (bytes) |
| `scratch_records` | Scratch record | As `records`, keyed by `app_id` and `id` |
| `scratch_records_fts` | Searchable scratch record (FTS5) | As `records_fts` |
| `scratch_events` | Change in a scratch | As `events`; ids start at 1,000,000,000,000, so none is an app event's |
| `scratch_idempotency` | Keyed write in a scratch | As `idempotency` |

**A scratch** is a preview's own `records` (`src/core/scratch.ts`). It starts as a copy of the app's newest 2,000 records up to 5 MB, or empty (always, while `agent_records` is 0), and takes 10 MB of writes (413 `scratch_full`). A publish, 7 unused days or turning `agent_records` off deletes it. No export holds it; a move between stores drops it.

### Scripts and connectors

| Table | One row per | Notable columns |
|---|---|---|
| `scripts` | App with a script | `grants`, `cursor`, `delivering_until` (lease), `next_run`, `failures`, `paused` |
| `script_runs` | Run | `version`, `trigger` (`scheduled`, `records`, `manual`), `dry_run`, `ok`, `error`, `logs`, `usage`, `ms` |
| `runs_in_flight` | Run writing now | `run_id`, `app_id`, `until` |
| `app_errors` | One error an app's pages met | `version`, `message` (cut), `at` (`path:line:column`), `count`, `first`, `last`, `preview`. At most `LIMITS.app_errors` an app |
| `usage` | App, UTC day, counter | `counter`, `n`. `app_id` of `owner:<id>` counts per owner: `ai`, `notify`, `browser` (`run_preview` runs), `history_bytes`, `export_started`, `stored_bytes`, `stored:<blob>`, `imports`, the counters of `addDaily`, and `new`. `all` holds everyone's: `browser`, `runs_ok`, `runs_failed`, `runs_until`, `d1_bytes` and `d1_gb:<n>` (day `once`, kept), and `d1_size`, a warning. An app's own use for `get_app` (`src/core/app-usage.ts`): `opened` (devices that day), `refused:<kind>:<code>:<field>`, `empty:<kind>`, `action:<name>`; at most `LIMITS.usage_counters` of each a day. The cron deletes rows older than `LIMITS.usage_days` |
| `connector_keys` | Saved key or OAuth connection | `name`, `host`, `header`, `scheme`, sealed value; OAuth and token-exchange fields |
| `oauth_flows` | Connection being set up | `state`, `verifier`, `expires`. Single use |
| `egress_log` | Outbound script request | `method`, `host`, `path`, `allowed`, `status` |

Connector values are sealed with AES-GCM under `SECRETS_KEY`, bound to owner, name, host and field, so none decrypts elsewhere.

### Everything else

| Table | One row per | Notable columns |
|---|---|---|
| `push_subscriptions` | Subscribed browser | `app_id` (`NULL` is the super app), `endpoint` (unique; held elsewhere: refused), `p256dh`, `auth`, `signin` (its session or app token, by hash), `last_ok`, `failed` |
| `native_push_devices` | The iOS app on a device | `token` (unique; a new registration moves it), `session` (the `sessions.token_hash` it is sent to only while that session lives), `bundle_id`, `environment`, `last_ok`, `failed` |
| `requests` | Ask typed in an ask box, or report from an app | `app_id` (`NULL` for a new app), `text`, `source` (`ask`, `app`) |
| `report_evidence` | Report, for `LIMITS.report_days` | `evidence` (JSON), `picture` (JPEG) |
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
- **Search rows** are deleted by their words: one whose words are only signs costs a scan.
- **No links between records**.
- **A photo on two records** is kept and counted twice. A script cannot read or upload a file.
- **History** can reach about 9 GB an account.
- **Migrations only add**, and change rows only once the previous Worker no longer needs the old form: a deploy migrates first, and a failed release rolls back to that Worker on the new schema.
