# Scripts

An app can have one **script**: code that runs on Handroll's servers, without the app being open. Use one when something must happen while nobody is looking: a reminder at a set hour, a record that is worked out from other records (a count, a total, a "next due" date) and has to stay right whoever changes them, tidying up every hour. Do not use one for what the page can do while it is open, or for a one-off change you can make yourself with `put_app_records`.

By default a script can do nothing. Everything it does is a **grant** the user approves: reading and writing the app's own records, sending the user a notification, asking an AI model (the `ai` grant), and reaching another service with `fetch` (only the hosts in the `hosts` grant). It never reaches another app, the app's files, or a host that was not granted.

## The file

- **`script.js` at the root**, uploaded through `write_app_files` `files` like any other file. It is versioned with the app and never served to the browser.
- **One plain JavaScript ES module.** No `import` (not even of your other files), no npm, no timers worth waiting on. `fetch` reaches only the hosts the user granted (see Connectors); without a `hosts` grant it throws. Standard JavaScript is there: `JSON`, `Date`, `Intl`, `Math`, `crypto.randomUUID()`.
- **Two optional named exports**, both `async`:

```js
export async function scheduled(ctx) {}         // on the schedule
export async function onRecord(events, ctx) {}  // after records change
```

Export only what you use. What a handler returns is kept as the run's `result` if it is JSON (up to 100,000 characters); return something short that says what happened.

## `ctx`

Every method takes **one object** and returns a promise (`ctx.ai.run` alone takes two arguments). The shapes are those of the MCP record tools (`list_app_records`, `put_app_records` and the rest), without `app`.

| Call | Returns |
|---|---|
| `ctx.records.list({kind?, cursor?, limit?})` | `{records, cursor}`, most recently changed first (by `updated`), without the trash; `limit` is 1 to 200 (default 50); pass `cursor` back for the next page, and stop when it is `null`. Without `kind` it lists every kind the script may read |
| `ctx.records.search({query, kind?, limit?})` | `{records}`, best match first, without the trash; `limit` is 1 to 200 (default 50) |
| `ctx.records.get({id})` | the record, also when it is in the trash (`deleted` is then a time) |
| `ctx.records.put({records: [{kind, data, id?, version?}], idempotency_key?})` | `{records, event_ids}`: the records as written, in the order given, and one event id for each; 1 to 100 records, all or nothing. With `id` and `version` it edits that record (`data` replaces the whole data); without them it creates one |
| `ctx.records.remove({id, version, idempotency_key?})` | `{record, event_id}`: the record as it now is, with `deleted` set; a soft delete, to the app's trash |
| `ctx.notify({title, body, url?, ttl?, urgency?, badge?})` | `{devices, sent, failed, removed}`, all counts: devices tried, taken by the push service, refused, and gone. `title` at most 80 characters, `body` at most 240. `url` is a path inside the app (default `/`) that a tap opens, so the nudge can land on the one thing it is about. `ttl` is whole seconds the push service may hold it for a device that is off or dozing (0 to 86,400, default 86,400); `urgency` is `"very-low"`, `"low"`, `"normal"` or `"high"` (default `"high"`). `badge` sets the count on the app's icon, a whole number from 0 to 9,999 (0 clears it), as `send_notification`'s does. A bad value throws `invalid` with a `field`. `devices: 0` means the user has not turned notifications on in the app on any device: nothing was sent, nothing counts toward the daily limit, and it is not an error |
| `ctx.ai.run(model, input)` | `{response}`: a language model's answer. Needs the `ai` grant; see AI below |
| `ctx.log(...parts)` | nothing; one log line. `console.log` and the other `console` levels do the same. At most 100 lines of 500 characters a run |
| `ctx.now` | the run's start time in unix milliseconds, fixed for the run |
| `ctx.trigger` | `{type: 'scheduled', at}` (`at` is the time it was due) or `{type: 'records', events}` |

A record is `{id, kind, data, version, created, updated, deleted}`, as everywhere else: `created`, `updated` and `ctx.now` are unix milliseconds, and `deleted` is `null` unless the record is in the trash.

- **Paging is not a snapshot.** A record that is changed while you page moves to the front of the order, so a pass that is still running can miss it. It is never listed twice. The change itself brings a new `onRecord` run if you listen to that kind.
- **Keep nothing in module variables.** The module may be loaded once and used for many runs, or loaded afresh; constants are fine, state is not. What must last goes in a record.
- **`idempotency_key` is remembered for 90 days**, for the app's script as a whole, not for one run. A `put` or `remove` whose key was used before writes nothing and returns the first call's result, in every later run in that time too. So a key must name the one change it guards: build it from the event id (`'seen-' + event.id`), never from a constant like `'summary'`, which would write once and then not again for 90 days. When in doubt leave it out and make the write idempotent instead (see "At least once" below).

**Refusals throw.** A call the platform refuses throws a `HandrollError` with `.code` and `.message` (and the same details the MCP tools give, such as `.current` on `stale`). You can `try`/`catch` it; uncaught, it fails the run.

- `forbidden`: outside the script's grants (below).
- `bad_request`: the input has the wrong shape, or names an AI model that is not on the list.
- `invalid`: a record does not fit its kind's schema.
- `stale`: the record changed since you read it; `.current` is the record now.
- `not_found`: no record with that id in this app.
- `conflict`: the record is in the trash (an edit or a second delete); an `id` you gave for a new record is already taken; the app has used its notifications for the last 24 hours (`ctx.notify`); or it has used its AI requests for today (`ctx.ai.run`).
- `upstream`: the AI model failed (`ctx.ai.run`).

`fetch` is different: a request Handroll refuses comes back as a 403 response, not a throw (see Connectors).

Catch what you can live with. A reminder that hits the notification limit should not fail the whole run: `try { await ctx.notify(…) } catch (e) { if (e.code !== 'conflict') throw e; }`.

## Grants

A script may do only what the user has granted it. You ask with `change_script_grants`, whose `script_grants` is:

```json
{
  "schedule": {"cron": "0 7 * * *", "tz": "Europe/London"},
  "on_record": ["recipe"],
  "records": {"recipe": "read", "summary": "write"},
  "notify": true
}
```

| Grant | Means |
|---|---|
| `schedule` | when `scheduled(ctx)` runs: `{"cron": "<five fields>", "tz": "<IANA time zone>"}`, both required. The fields are minute, hour, day of month, month and day of week, on the clock of `tz`, the user's own (ask them for the zone). Hourly or slower: a schedule with two runs less than 60 minutes apart, like `*/5 * * * *` or `0,30 * * * *`, is refused with `invalid` on `script_grants.schedule`, and so is anything but a cron and a `tz`. Three examples: `{"cron": "0 * * * *", "tz": "UTC"}` every hour on the hour; `{"cron": "0 7 * * *", "tz": "Europe/London"}` every day at 7:00; `{"cron": "30 7 * * 1-5", "tz": "Europe/London"}` at 7:30 on weekdays |
| `on_record` | kinds whose changes call `onRecord`; each must also be in `records` |
| `records` | what it may do with each kind, by kind name: `"read"`, or `"write"` to also create, change and delete its records. A kind left out is out of reach |
| `notify` | it may call `ctx.notify` |
| `ai` | `true`: it may call `ctx.ai.run`, at most 50 requests a day. The user reads "It can use AI (at most 50 requests a day)". See AI below |
| `hosts` | the outside hosts `fetch` may reach: a list of `{host, methods?, secret?}`, at most 10. The user reads one sentence for each host, like "It can contact api.open-meteo.com (read only)". See Connectors below |

- **Always send the full set.** What you leave out is removed.
- **Adding anything needs the user's approval, once.** Adding means a kind newly read, written or listened to, `notify` or `ai` turned on, a schedule that is new or different, a host that is new, a method new to a host, or a key on a host that had none (or a different key). Always give `reason` then: one or two plain sentences (1,000 characters at most), shown to the user on the approval page as your words.
- **What the user reads.** The approval page lists the whole new set in plain sentences. For the set above, in an app called Recipes, exactly these:
  - "Recipes may run code every day at 7:00"
  - "…and when recipes change"
  - "It can read recipes; it can add, change and delete summaries"
  - "It can send you notifications (at most 20 a day)"

  With `{"cron": "0 * * * *", "tz": "UTC"}` the first is "Recipes may run code every hour, on the hour". With `on_record` and no schedule it is "Recipes may run code when recipes change"; with neither, "Recipes may run code only when you or an agent starts it". A script granted no kinds reads "It cannot read or change what Recipes keeps". The sentences for `ai` and `hosts` come last, as the table above words them. Tell the user the same thing in the same words before you send them the link.
- **Waiting for the approval.** Adding a grant is one of the changes that wait for the user (see "Changes that wait for the user" in the core guide): the result is `"pending"` with `approval.url` for them, and `get_approval {approval_id}` tells you what they decided. A denied request changes nothing: the grants are as they were before, and the `script.js` you uploaded stays in the draft.
- **Removing applies at once**, with no approval. `{}` removes everything.
- **Ask for the least that does the job.** The user reads the list; a script that asks to write every kind looks like one to refuse.
- **Kinds must exist first.** If the script needs a new kind (a `summary`), add the kind with `change_app_kinds`, wait for that approval, then send the grants with `change_script_grants`. `kinds` takes only the kinds you add or change, each in full; kinds you do not name are kept, so do not resend them. Grants that name a kind the user has not approved yet are refused, and nothing is asked for the script.
- Give the installed app access to what the script writes (`"summary": "read"`), or the app's pages cannot show it. An app has two sets of grants: `grants`, for its own pages, and `script_grants`, for its script. Neither limits the other, and both give access to records in the same `records` shape. When you add a kind, send the installed app's access with it: `change_app_kinds {app, kinds: [<the new kind>], grants: {"records": {"summary": "read"}}, reason}`. That `grants.records` names only the kinds the call adds, and the access is approved together with the kind, in one approval. Access to a kind the app already has is changed with `change_app_grants`, whose `grants` is always the **full set**, as `get_app` returns it: `{"records": {…}, "share_target": …}` with `"read"` or `"write"` for every kind the pages use. A kind you leave out loses its access, and `share_target` left out is false. Like script grants, a change that adds anything waits for the user, and one that only removes applies at once.

**Only the published `script.js` runs on triggers.** A draft's script runs only when you run it yourself, with `dry_run_script` or `run_script`. Grants without a published script do nothing, and nothing is caught up later: record changes made before the grants were approved and the script published are never handed to `onRecord`, and a scheduled hour that passed is not run late. So after the first publish, build what the script keeps with one real `run_script`.

**The schedule.** A cron expression and a time zone, like `{"cron": "30 7 * * 1-5", "tz": "Europe/London"}`: 7:30 on weekdays, on the clock in London. Hourly or slower: no two runs of one schedule are less than 60 minutes apart, so `*/5 * * * *` is refused. A run can start up to 5 minutes late (the platform looks every five minutes); `ctx.trigger.at` is when it was due.

- **The first run** is the next time the schedule comes round after the user approves: approved at 7:25 on a Tuesday with `30 7 * * 1-5`, it runs at 7:30 that day; approved at 7:35, the next day. The same holds after the user resumes a paused script.
- **Daylight saving.** The times follow the clock on the user's wall all year: 7:30 stays 7:30. On the day the clocks skip a time, it runs at the moment they jump; on the day a time comes twice, it runs once.
- **Missed runs are not made up.** If several were missed, the script runs once.
- The time zone is checked when you send the grants; a name that is not an IANA zone is refused there.

**Record changes.** After any record of an `on_record` kind is created, edited, deleted, restored or undone, by the phone, by you or by the user, `onRecord(events, ctx)` is called shortly afterwards. An undo is a change like any other, made by whoever undid it: undoing a write to a kind in `on_record` calls `onRecord`, also when the write undone was the script's own. The write itself has already succeeded and does not wait for the script.

- Each event is `{id, action, record_id, kind, before, after, created}`. `action` is `record.create`, `record.update`, `record.delete` or `record.restore`; `before` and `after` are the whole record on either side of the change (`before` is `null` for a create; after a delete, `after.deleted` is a time in unix milliseconds). `id` is the event's number, rising and unique; `created` is when the change happened, in unix milliseconds.
- **Batched.** Several changes close together arrive as one call with several events, up to 100, oldest first.
- **At least once.** After a crash a batch can be handed over a second time. So make every write **idempotent**: work the answer out from the records as they are now, not from the events (count the recipes; do not add one per `record.create`), and keep a derived record as **one** record that you look up and then update, creating it only when it is not there. Do not invent a fixed id for it: record ids are unique across all of Handroll.
- **Runs can overlap.** Two `onRecord` runs of one app never run at the same time, but a scheduled run, or one you start yourself, can run beside an `onRecord` run. Two runs that both find no derived record will each create one, and nothing in the platform forbids two. So when you look it up, expect that there may be more than one: keep the oldest (smallest `created`) and remove the rest, as the worked example does. Two runs that edit the same record at once: one gets `stale`. Let that run fail or catch it; the other run wrote the answer.
- **A script's own writes never trigger it**, so writing a kind you also listen to cannot loop.
- A run that fails is not retried with the same events; the next change brings a new run.
- **So a derived record can be out of date** after a failed run, or once the day's 200 runs are used up (see Limits). The cure is a schedule: have `scheduled` work the record out again too, as the worked example does, and an hourly or daily run puts right whatever was missed.

**When a key is missing.** While a key that a host in the script's grants names is not saved in Handroll for that host, or its connection has lapsed, the triggers do not run: a scheduled hour passes with no run, and record changes are skipped. Nothing is caught up once the user saves the key, and nothing counts as a failure. So a script that must not miss a change catches up on its schedule, as above. `run_script` and `dry_run_script` still run, and a `fetch` that needs the key is refused with a 403.

## Limits

| Limit | |
|---|---|
| Calls and requests | 50 a run, all together: every call on `ctx.records`, `ctx.notify` and `ctx.ai.run`, and every `fetch`, also one that Handroll refuses with a 403. `ctx.log` does not count. Read in pages of 200 and write in batches of up to 100 records. (`usage.calls` in a run's result counts the `ctx` calls only; the limit counts the `fetch` requests as well) |
| Time | about 25 seconds a run, waiting on AI and `fetch` included, and little computing time: a script is for a few reads and writes, not for crunching |
| Runs from record changes | 200 a day per app; the day is the UTC date, whatever the schedule's time zone. Past that, changes are skipped until the next UTC day, not queued. Scheduled runs and the runs you start yourself do not count |
| Notifications | 20 in any 24 hours per app (a rolling window, not a calendar day), shared with `send_notification` and counted for a `run_script` run too. Past that, `ctx.notify` throws `conflict` |
| AI requests | 50 a day per app, by UTC date, dry runs and approved trials included. Past that, `ctx.ai.run` throws `conflict` |
| One AI request | the `input` is at most 32,000 bytes as JSON; the answer is at most 400 tokens (`max_tokens`), and 256 when you leave `max_tokens` out. Handroll gives up after 20 seconds and `ctx.ai.run` throws `upstream` |
| Hosts | at most 10 in a script's grants |
| One `fetch` request | a body of at most 1,000,000 bytes. The answer's size is not limited |
| Failures | after 5 failed runs in a row the triggers are **paused** and the user is told. Scheduled and record runs share the one count, and any of them succeeding sets it back to zero; the runs you start yourself neither count nor reset it. A run fails when the handler throws, an uncaught refusal included, or a limit cuts it off. Only the user resumes the triggers, under Inside the app in Handroll (a script that stopped after failing also has Resume in the notice at the top of the app); `get_app` shows `script.paused` and `script.paused_reason` (`"failures"` or `"owner"`). Fix the script, publish, and ask them to resume |

A run that goes over the call or time limit is cut off: `ok` is false, `error` names the limit, and its logs are lost. A handler that throws keeps the log lines written before the throw.

**When the app needs the user.** `list_apps` and `get_app` give each app an `attention` list, empty when all is well. Each entry has a `reason`; a key's also has `secret` and `host`:

| `reason` | What to do |
|---|---|
| `script_stopped` | Failed runs paused the triggers. Read the errors in `script.last_runs`, fix the script, publish, and ask the user to resume it in Handroll: the notice at the top of the app has Resume, and so does Inside the app |
| `script_needs_key` | The key `secret` is not saved for `host`, so the triggers are held. Only the user can save it, under Settings, "Keys & connected services": tell them which key and which host |
| `connection_lapsed` | The service stopped accepting the connection `secret` for `host`, so the triggers are held. Only the user can reconnect it, in the same place: tell them which one and its host |
| `script_not_set_up` | The published script has no grants yet, as in a copied app. Ask for them with `change_script_grants` |

## Testing a script

Two tools run one handler once, now: `dry_run_script` writes and sends nothing, and `run_script` is a real run. Both return `{ok, result, error, logs, writes, notifications, usage, ms, run_id, message}`. A script that throws is a normal result with `ok: false`.

| Argument | |
|---|---|
| `app` | the app's slug, as in every tool: the short lowercase name in its address (`recipes`), not its display name or id |
| `handler` | `"scheduled"` or `"onRecord"`. Always required, also when the script exports only one |
| `events` | for `onRecord`: up to 100 events to pretend happened. Default: an empty list |
| `draft` | `true` (the default): the draft's `script.js`, or the live one when there is no draft. `false`: the published one |
| `script_grants` | `dry_run_script` only: a grant set to try in place of the approved one |

1. **Dry run with the grants you mean to ask for**: `dry_run_script {app, handler: "scheduled", script_grants: {…}}`. This works before the user has approved anything: the script runs once as if it had that set, nothing is stored, and the user is not asked. The set is checked as `change_script_grants` checks it (the kinds must exist). Without `script_grants` a run is held to the approved grants, and before any are approved every `ctx` call throws `forbidden`.
2. **What a dry run does.** Reads are real. Writes and notifications are checked and listed in `writes` and `notifications` (each notification with its `url`, `ttl` and `urgency` as a real run would send them), but nothing is written or sent:
   - `ctx.records.put` checks the grant, the kind, the schema and, for an edit, the version and the trash. It returns `{records, event_ids: []}` with the records as they would be: an edit has its next `version`; a new record has `version: 1` and a made-up `id` that no real record will have, so do not keep it. It does not look up `idempotency_key`.
   - `ctx.records.remove` returns `{record, event_id: null}`, the record as it would be in the trash.
   - `ctx.notify` checks `title`, `body`, `url`, `ttl` and `urgency`, then returns `{devices: 0, sent: 0, failed: 0, removed: 0}` whatever devices exist, and is not checked against the daily limit. A script that branches on `devices` takes its "nobody is listening" path in a dry run.
   - A later read in the same run does not see the writes that were only checked.
   - `ctx.ai.run` is real: it asks the model and spends one of the day's 50 requests (see AI). With `script_grants` it works only if the user has already approved `ai`; otherwise it throws `forbidden`.
   - `fetch` sends `GET` only. With `script_grants` nothing leaves for a host the user has not already approved, and it never uses a key (see Connectors).
3. **Pretend events for `onRecord`**: `events: [{"action": "record.create", "kind": "recipe", "after": <a record from list_app_records>}]`. `action`, `kind` and `after` are required. What you leave out is filled in: `before` is `null`, `record_id` is `after.id`, `id` is the event's place in the list from 1, and `created` is now. A real event always has all seven, so give `before` yourself when the script reads it. For `scheduled`, `ctx.trigger.at` is the time of the run; you cannot set it.
4. **Ask for the grants**: once the dry run does what you want, send the same set with `change_script_grants {app, script_grants, reason}` and wait for the approval (above).
5. **A real run of the draft**: `run_script {app, handler}`, with the approved grants. It writes and sends for real, and a notification counts toward the 20. Check the records with `list_app_records`. `undo {app, run_id}` reverses everything the run wrote (`run_id` takes the place of `event_id`); a notification cannot be taken back.
6. **Publish** with `publish_app`. From then on the triggers run it. Either tool with `draft: false` runs the published script.
7. **Check on it later** with `get_app`: `script.last_runs` holds the last 10 runs with `ok`, `error` and the last 20 log lines of each.

Never upload a script that loops without end; a run that hangs is cut off and counts as a failure.

## What the user sees

Each run that wrote records, sent a notification or failed is one line in the app's Activity in Handroll ("Recipes' script ran at 7:00: 1 change, 1 notification"), with its logs. Writes are attributed to the script, not to you. The user can **undo a run** there, and can pause and resume the script under Inside the app. So write log lines a person can read.

## A worked example

Recipes keeps one `summary` record up to date whenever a recipe changes, and reminds the user every morning at 7. The summary holds how many recipes there are and the title of the latest, meaning the one added last (the greatest `created`), not the one edited last. The app has two kinds:

```json script_kinds
[
  {"name": "recipe", "schema": {"type": "object", "properties": {"title": {"type": "string"}, "ingredients": {"type": "array", "items": {"type": "string"}}, "steps": {"type": "string"}}, "required": ["title"], "additionalProperties": false}},
  {"name": "summary", "schema": {"type": "object", "properties": {"count": {"type": "integer"}, "latest": {"type": "string"}}, "required": ["count", "latest"], "additionalProperties": false}}
]
```

`script.js`:

```js script.js
// Recipes: one `summary` record that always says how many recipes there are and which was added last,
// and a reminder each morning.

/** Work the summary out from the recipes as they are now, and save it if it differs. Safe to run twice, or beside another run. */
async function summarise(ctx) {
  let count = 0;
  let newest = null;
  let cursor;
  do {
    const page = await ctx.records.list({ kind: 'recipe', limit: 200, ...(cursor && { cursor }) });
    for (const recipe of page.records) if (!newest || recipe.created > newest.created) newest = recipe; // times are unix milliseconds
    count += page.records.length; // the trash is not listed
    cursor = page.cursor;
  } while (cursor);
  const data = { count, latest: newest ? newest.data.title : '' };

  // One summary: the oldest. Two runs at once can each have made one; the extra goes to the trash.
  const [found, ...extra] = (await ctx.records.list({ kind: 'summary' })).records.sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
  for (const record of extra) await ctx.records.remove({ id: record.id, version: record.version });
  if (found && found.data.count === data.count && found.data.latest === data.latest) return data; // nothing to write
  await ctx.records.put({ records: [{ kind: 'summary', data, ...(found && { id: found.id, version: found.version }) }] });
  return data;
}

export async function onRecord(events, ctx) {
  const summary = await summarise(ctx);
  ctx.log(`${events.length} recipe ${events.length === 1 ? 'change' : 'changes'}: now ${summary.count} recipes`);
  return summary;
}

// Works the summary out again as well, so a change that a failed or skipped run missed is put right by morning.
export async function scheduled(ctx) {
  const summary = await summarise(ctx);
  if (!summary.count) return 'no recipes yet, so no reminder';
  try {
    const sent = await ctx.notify({
      title: 'What are you cooking today?',
      body: `You have ${summary.count} ${summary.count === 1 ? 'recipe' : 'recipes'}. The latest is ${summary.latest.slice(0, 80)}.`,
    });
    ctx.log(`reminded on ${sent.sent} of ${sent.devices} devices`);
  } catch (error) {
    if (error.code !== 'conflict') throw error; // today's notifications are used up: not worth a failed run
    ctx.log('no reminder: the notification limit is reached');
    return 'not reminded';
  }
  return 'reminded';
}
```

Its grants, exactly what it uses and no more (with the user's own time zone):

```json script_grants
{
  "schedule": {"cron": "0 7 * * *", "tz": "Europe/London"},
  "on_record": ["recipe"],
  "records": {"recipe": "read", "summary": "write"},
  "notify": true
}
```

In order:

1. The kinds exist (from `create_app`, or `change_app_kinds {app, kinds: [<the summary kind>], grants: {"records": {"summary": "read"}}, reason}` and its one approval).
2. `write_app_files {app, files: {"script.js": "…"}}`. The file lands in the draft at once; uploading a script needs no approval, because without grants it can do nothing.
3. `dry_run_script {app, handler: "onRecord", script_grants: {…}}`: a dry run with the grants above, before anyone has approved them. `writes` shows the one `summary` it would put. Then `dry_run_script {app, handler: "scheduled", script_grants: {…}}` and read `notifications`.
4. `change_script_grants {app, script_grants: {…}, reason: "To keep the recipe count current and remind you each morning."}`. The result is `pending`: tell the user what the page will say, give them `approval.url`, wait, and check with `get_approval {approval_id}`.
5. `run_script {app, handler: "onRecord"}`, then `list_app_records {app, kind: "summary"}` to see it. This run also builds the summary for the recipes that were there before the script.
6. `publish_app`. Add a recipe and, a moment later, the summary has changed.
7. The reminder reaches only devices where the user turned notifications on in the app, so the app's page needs the switch from the Notifications section above.
