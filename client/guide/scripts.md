# Scripts

An app can have one **script**, `script.js`: code that runs on Handroll's servers while the app is closed. Use one for what must happen unwatched: a reminder at a set hour, or a record worked out from others (a count, a "next due" date), kept right whoever changes them. Not for what the page or one `put_app_records` can do.

By default a script can do nothing. Everything it does is a **grant** the user approves, and it never reaches another app or the app's files.

## The file

- **One plain JavaScript ES module** at the root. No `import` (not even of your own files), no npm, no timers worth waiting on. `JSON`, `Date`, `Intl`, `Math` and `crypto.randomUUID()` are there.
- **Two optional `async` exports**; export only what you use:

```js
export async function scheduled(ctx) {}         // on the schedule
export async function onRecord(events, ctx) {}  // after records change
```

A handler's JSON return value (up to 100,000 characters) is the run's `result`: a short note of what happened.

## `ctx`

Every method takes **one object** (`ctx.ai.run` takes two) and returns a promise, shaped as the MCP tools' without `app`.

| Call | Returns |
|---|---|
| `ctx.records.list({kind?, cursor?, limit?})` | as `list_app_records`, without the trash. Without `kind`, every kind the script may read |
| `ctx.records.search({query, kind?, limit?})` | as `search_app_records`, without the trash |
| `ctx.records.get({id})` | the record, also from the trash (`deleted` is then a time) |
| `ctx.records.put({records, idempotency_key?})` | as `put_app_records`: `{records, event_ids}` |
| `ctx.records.remove({id, version, idempotency_key?})` | `{record, event_id}`: the record, now in the trash |
| `ctx.notify({title, body, url?, ttl?, urgency?, badge?})` | as `send_notification`: `{devices, sent, failed, removed}`, all counts. `devices: 0`: on nowhere, so nothing is sent or counted, and no error |
| `ctx.ai.run(model, input)` | `{response}`, with the `ai` grant: see the part `ai` |
| `ctx.log(...parts)` | one log line, as `console.log`; at most 100 lines of 500 characters a run |
| `ctx.now` | the run's start time, fixed for the run |
| `ctx.trigger` | `{type: 'scheduled', at}` (`at`: when it was due) or `{type: 'records', events}` |

A record is `{id, kind, data, version, created, updated, deleted}`; times, `ctx.now` included, are unix milliseconds.

- **Paging is not a snapshot.** A record changed while you page moves to the front, so a pass can miss it; its change brings an `onRecord` run if you listen to that kind.
- **Keep nothing in module variables.** The module may serve many runs or be loaded afresh: keep constants only. What must last goes in a record.
- **`idempotency_key` is remembered for 90 days**, across all the app's runs: a used key writes nothing and returns the first result. Build it from what it guards (`'seen-' + event.id`), never a constant like `'summary'`, which writes once and then not again for 90 days. Else leave it out (see "At least once").

**Refusals throw** a `HandrollError` with `.code`, `.message` and the tools' details (`.current` on `stale`); uncaught, it fails the run. `forbidden` is a call outside the grants; `conflict` also means the day's notifications or AI requests are used up. Catch what you can live with, as the worked example does.

## Grants

Give a new app's `script_grants` to `create_app`, approved with the app; later, ask with `change_script_grants`. The worked example's set:

```json script_grants
{
  "schedule": {"cron": "0 7 * * *", "tz": "Europe/London"},
  "on_record": ["recipe"],
  "records": {"recipe": "read", "summary": "write"},
  "notify": true
}
```

Schedules: `{"cron": "0 * * * *", "tz": "UTC"}` is every hour on the hour, `{"cron": "0 7 * * *", "tz": "Europe/London"}` every day at 7:00, `{"cron": "30 7 * * 1-5", "tz": "Europe/London"}` 7:30 on weekdays.

- **What the user reads.** For the set above, in an app called Recipes, the approval page lists exactly:
  - "Recipes may run code every day at 7:00"
  - "…and when recipes change"
  - "It can read recipes; it can add, change and delete summaries"
  - "It can send you notifications (at most 20 a day)"

  Hourly reads "Recipes may run code every hour, on the hour". With `on_record` and no schedule: "Recipes may run code when recipes change"; with neither, "Recipes may run code only when you or an agent starts it". No kinds: "It cannot read or change what Recipes keeps". Then `ai`: "It can use AI (at most 50 requests a day)", and one sentence per host, like "It can contact api.open-meteo.com (read only)". Tell the user those words before you send the link.
- A denial changes nothing; `script.js` stays in the draft.
- **Ask for the least that does the job:** a script that writes every kind looks like one to refuse.
- **Kinds come first.** `create_app`'s grants may name its kinds. Later, add a new kind with `change_app_kinds` and wait for its approval before sending grants that name it. Pass the pages' access with it (`grants: {"records": {"summary": "read"}}`): the pages cannot show what the script writes without it.

**Nothing is caught up**: record changes from before the grants were approved and the script published never reach `onRecord`. So after the first publish, build what the script keeps with one `run_script`.

**The schedule.** A run can start up to 5 minutes late; `ctx.trigger.at` is when it was due.

- **The first run** is the next time the schedule comes round after the user approves or resumes: approved at 7:25, `30 7 * * *` runs at 7:30 that day.
- **Daylight saving.** 7:30 stays 7:30 on the wall clock. A skipped time runs when the clocks jump; a time that comes twice runs once.
- **Missed runs are not made up**: after several, it runs once.

**Record changes.** After a record of an `on_record` kind is created, edited, deleted, restored or undone by anyone (undoing the script's own write too), `onRecord(events, ctx)` runs shortly afterwards. The write does not wait for it.

- Each event is as `dry_run_script`'s `events` describes; `id` rises with each change.
- **Batched.** Changes close together arrive as one call, up to 100 events, oldest first.
- **At least once.** After a crash a batch can come twice. So make every write **idempotent**: work the answer out from the records as they are now, not from the events (count the recipes, not one per `record.create`), and keep a derived record as **one** record you look up and update, creating it only when absent. Never a fixed id: record ids are unique across Handroll.
- **Runs can overlap.** `onRecord` runs never overlap each other, but a scheduled or manual run can run beside one. Two runs that find no derived record each create one: keep the oldest (smallest `created`) and remove the rest, as the worked example does. Two runs editing one record: one gets `stale`.
- **A script's own writes never trigger it**, so it cannot loop.
- A failed run is not retried; the next change brings a new run. So have `scheduled` work a derived record out again too: it puts right what a failure or the day's limit missed.

## Limits

| Limit | |
|---|---|
| Calls and requests | 50 a run, all together: every `ctx` call but `ctx.log`, and every `fetch`, refused ones too. Read in pages of 200, write in batches of 100 |
| Time | about 25 seconds a run, AI and `fetch` included, and little computing: a few reads and writes, not crunching |
| Runs from record changes | 200 a day per app, by UTC date. Past that, changes are skipped, not queued |
| Manual runs | 200 a day per app, by UTC date, dry runs included |
| Notifications | 20 in any 24 hours per app, shared with `send_notification` |
| AI requests | 50 a day per app, by UTC date, dry runs and approved trials included |
| One AI request | input at most 32,000 bytes as JSON; the answer is at most 320 tokens. Handroll gives up after 20 seconds |
| Hosts | at most 10 in a script's grants |
| One `fetch` request | a body of at most 1,000,000 bytes; the answer is not limited |
| Failures | 5 failed runs in a row (a throw, an uncaught refusal, a limit cut-off) **pause** the triggers, and the user is told. Scheduled and record runs share the count and a success resets it; manual runs neither count nor reset it |

A run cut off by a limit has `ok: false`, `error` naming the limit, and no logs; one that throws keeps its lines.

**When the app needs the user**, `list_apps` and `get_app` list why in `attention`:

| `reason` | What to do |
|---|---|
| `script_stopped` | Read the errors in `script.last_runs`, fix the script, publish, and ask the user to resume it: only they can, from the notice at the top of the app or Inside the app |
| `script_needs_key` | Ask the user to save the key `secret` for `host`, under Settings, "Keys & connected services" |
| `connection_lapsed` | Ask the user to reconnect the connection `secret` for `host`, in the same place |
| `script_not_set_up` | The published script has no grants yet, as in a copied app: ask with `change_script_grants` |
| `notify_reaches_no_device` | The last notification reached no device: ask the user to turn them on in the app |

While a key or connection is missing, the triggers are held: nothing runs, fails or is caught up later. `run_script` and `dry_run_script` still run, and a `fetch` that needs the key gets a 403.

## Testing a script

A script that throws is a normal result with `ok: false`. `run_script` runs only the live `script.js`; a draft runs only in `dry_run_script`, where a `fetch` needing a key gets a 403.

- **In a dry run** a new record in `writes` has a made-up `id`. `idempotency_key` is not looked up, and a later read does not see unwritten writes. `ctx.notify` returns `devices: 0`, so the script takes its "nobody is listening" path. `ctx.ai.run` is real (see `ai`); `fetch` sends `GET` only (see `connectors`). With `script_grants`, both reach only what the user already approved.
- **Pretend events**: `before` defaults to `null`: give it if the script reads it. For `scheduled`, `ctx.trigger.at` is the run's time.
- **Later**, `get_app`'s `script.last_runs` has the last 10 runs, 20 log lines each.
- A run that wrote, notified or failed is a line in Activity, with its logs, which the user can undo. Write logs a person can read.

## A worked example

Recipes keeps one `summary` record (how many recipes, and the title of the one added last) up to date, and reminds the user at 7 each morning. Its kinds:

```json script_kinds
[
  {"name": "recipe", "schema": {"type": "object", "properties": {"title": {"type": "string"}, "steps": {"type": "string"}}, "required": ["title"], "additionalProperties": false}},
  {"name": "summary", "schema": {"type": "object", "properties": {"count": {"type": "integer"}, "latest": {"type": "string"}}, "required": ["count", "latest"], "additionalProperties": false}}
]
```

`script.js`:

```js script.js
// Work the summary out from the recipes as they are now; save it if it differs. Safe twice, or beside another run.
async function summarise(ctx) {
  let count = 0;
  let newest = null;
  let cursor;
  do {
    const page = await ctx.records.list({ kind: 'recipe', limit: 200, ...(cursor && { cursor }) });
    for (const recipe of page.records) if (!newest || recipe.created > newest.created) newest = recipe;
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

// Works the summary out again too, so a change a failed or skipped run missed is put right by morning.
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
    return 'not reminded';
  }
  return 'reminded';
}
```

Its grants are the set under Grants, with the user's own time zone. In order:

1. The kinds exist, from `create_app` or `change_app_kinds`. For a new app, give `create_app` the kinds and grants in one call and skip step 3.
2. `write_app_files {app, files: {"script.js": "…"}}`, then `dry_run_script` with `handler: "onRecord"` and the grants as `script_grants`: `writes` shows the one `summary` it would put. Then `handler: "scheduled"`, and read `notifications`.
3. `change_script_grants {app, script_grants, reason: "To keep the recipe count current and remind you each morning."}`. Tell the user what the page will say, give them `approval.url`, and wait.
4. `publish_app`; once the user approves, `run_script {app, handler: "onRecord"}` builds the summary for existing recipes.
5. Add a recipe and, a moment later, the summary has changed.
6. The reminder reaches only devices where the user turned notifications on: the page needs the core guide's Notifications switch.
