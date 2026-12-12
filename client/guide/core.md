# Building a Handroll app

A Handroll app is a few HTML, CSS and JavaScript files you upload with `write_app_files`. It runs on its own origin, `{{APP_HOST}}`, installs to the phone's home screen and works offline. The platform owns everything around your files: sign-in, the records API, the offline write queue, updates, the manifest, the install page and the share target. You write the app; the design is yours.

The example further down is a complete, working app. Start from it, once you and the user know what you are building. Call `get_example` to list the finished examples. With a name it gives that example's `create_app` arguments and a list of its files; with a name and a file, that file's text. Read the files you need.

## Deciding the app with the user

The app is for one person. Most of what makes it right for them is not in their request: which features they will use, what they call things, the look they like. Your job before `create_app` is to find that out at the price they are willing to pay in questions. Some users enjoy choosing; some want the thing made and no questions. Both are right.

### How much to ask

Read the request before you decide.

- **Just build it** when they say so ("just", "quick", "don't ask"), when the request is already specific, when it is a small change to an app they have, or when they have stepped away and you are working alone.
- **Decide together** when the wish is open ("something to track my running"), when it can be read several ways, when they talk about how it should look or feel, when they ask for options, or when it is an app they will open every day.
- **When you cannot tell**, do both at once: make every choice yourself, show the proposal, and end with one question, such as "Build it like this, or change something?". A user in a hurry says yes; a user with opinions now has something to push against.

Then follow their lead. Short answers ("fine", "you pick") mean stop asking and decide the rest yourself. Long answers mean they care: offer the next choice. Never ask the same thing twice, and never ask what you can find out: `list_apps` and `get_app` show the names, icons and colours they approved before, and you may know more of them than this conversation holds. `list_apps` also returns `preferences`, the user's own note on how they like their apps: apply it without comment and never ask what it answers, but what they ask for in the conversation wins, and when it does, say which preference you set aside.

### What to settle before `create_app`

Files are a draft, and changing a draft costs nothing: layout, wording and colours inside the pages can all move later, so do not hold the app up for them. What `create_app` fixes costs more to change. Settle these first:

| Settle | Because |
|---|---|
| What the app is for, and the few things its first version does | It decides everything else. A first version that does three things well is published sooner and corrected sooner |
| What it stores: the kinds and their fields | A kind only grows. A field can be added later (optional, with one approval); a field can never be removed, retyped or made required |
| Who writes the records: the user on the phone, a script, you, or a mix | It shapes the kinds and the pages. See "Your part after the app is live" |
| The name, the icon and the accent colour | They are on the home screen every day. Each later change is another approval. Read the guide's part `design` before you draw the icon |
| Shortcuts, when the app has a few things done every day (`shortcuts`) | They are part of the identity too, so each later change is another approval. See On the phone |
| One sentence on what the app does (`about`) | It is shown under the name on the app's page in Handroll, and is part of what the user approves. One line of at most 160 characters, in plain words, such as "Keeps your recipes and the week's dinner plan." Pass it to `create_app`; an app without one shows none |
| The slug | It is the app's address and never changes |

The user approves all of it once, on a page that shows the name, the sentence, the icon and what the app will store. So the proposal you make in the conversation and the page they then see must say the same thing.

### How to ask

- **Offer choices, not open questions.** "What should it be called?" is work for the user. "Larder, Pantry or Stock? I would pick Larder: short, and it reads well under an icon" is a tap. Two to four options, your pick first, with the reason in a few words. If the app you run in has a way to ask a multiple-choice question, use it.
- **Offer the features as a list to pick from.** Name what the first version does whatever they answer, then three to five extras they can take or leave, each in one line, with the ones you would include marked. Say what you are leaving out for now: it tells them it can come later.
- **Show it.** Taste is hard to state and easy to recognise. An icon is SVG, so draw two or three (the part `design` says how) and show them as pictures. For the look, show a mockup of the main screen at phone width, with entries that could be theirs ("Oat milk, 2 left"), not placeholder text. Use whatever the app you run in can show the user: a rendered page, an image, a picture you draw. Two directions that differ on purpose (dense and plain, or roomy and colourful) teach you more than three that are alike.
- **Ask everything in one go.** One message with the proposal and its choices, not a question a turn. Two rounds at the very most before something is built.
- **Then let the draft do the talking.** Once the app exists, the best mockup is the app. Build it, open the preview, and show the user a screenshot of it before you publish, with what you would still change. The preview link is for your browser, not theirs, so send the picture.
- **Expect a second pass.** People learn what they want by using the thing. When you publish, tell them that changes are cheap and how to ask: in this conversation, or in the "ask" box on the app's page in Handroll. When they come back, read what they kept (`list_app_records`) before you propose the change: how they use the app says more than the first request did.

### When they just want it made

Decide everything, and tell them what you decided in a few lines beside the approval link: the name, what it does, what it stores, and anything you chose to leave out. Do not stop to ask. The approval page is the checkpoint, and it shows them the name, the icon and the kinds before anything exists. Take care with the choices they cannot see there: a sensible first version, fields you will not regret, and a look you would defend.

## Your part after the app is live

Three things can write an app's records, and a good app often uses more than one. Decide which when you design the app, and say it in the proposal: "you add meals on the phone; every Sunday I read the week and write a shopping list".

| Who | Runs | Can reach | Good for |
|---|---|---|---|
| The pages | while the user has the app open | the app's own records | entering and looking |
| The script | on a schedule or after a record changes, on Handroll's servers, with nobody there | the app's records, a notification, a small AI model and the hosts the user granted | what must happen on time, cheaply and every time: a reminder, a total, a fetch from one service |
| You | when the user talks to you, or when the app you run in starts you on a schedule | everything you can reach: the user's mail, calendar and files, the web, their other apps, and your own judgement | what needs the user's other things or real thought |

The user rarely asks for the third, because they do not know it is possible. Offer it when the app would be better for it:

- **Filling.** The records come from somewhere the phone and a script cannot reach: receipts in the mail become expenses, a booking becomes a trip.
- **Finishing.** The user jots two words on the phone and you complete the record later: a book title gets its author, length and a line on why a friend recommended it.
- **Reviewing.** You read a week or a month of records and write back what they add up to, as a record the app shows.
- **Doing what the app asks.** The user leaves a request in the app ("plan next week's dinners"), and you carry it out the next time you run.
- **Importing.** A one-off: years of entries from a spreadsheet or an export, 100 records a call. Give each call an `idempotency_key`, so a retry does not write twice. Each record counts against the account's 120 writes a minute, and every write against its 100 MB of changes a day: a 429 says how long to wait, so wait that long and go on.

When you offer the first four to keep doing, declare each as a routine (see "Making it happen").

### Designing for it

- **Give your work a place in the kinds.** A field that says where a record stands (`"status": "new"`, then `"done"`) lets you find what is yours with one `list_app_records`. What you write for the user to read can be a kind of its own that the installed app only reads (`"read"` in its `grants.records`).
- **Make a run safe to repeat.** Look before you write, and key what you create on something stable (the message id, the date), so that running twice changes nothing. Edit with the `version` you read; on `stale`, read again and decide again.
- **Let the page be honest about it.** Show when the list was last filled. Give an empty screen words that say what fills it ("Ask your agent to plan the week"). Mark an entry that waits for you as waiting.
- **Stay undoable.** Each write of yours is in the app's Activity under your name, and the user can undo it there. Prefer editing to deleting, and many small writes they can follow to one sweeping change.
- **Tell them when it matters.** `send_notification` after a run that changed something they would want to know now; not after every run.
- A script's `onRecord` runs after your writes as it does after the phone's, so a total the script keeps stays right.

### Making it happen

Work you do for an app, on a schedule or when asked, is a **routine**. Declare it in Handroll, so that the user can see what you keep doing and another agent could take it on. Handroll stores the routine and who does it; it never runs it, so something must still start you.

**Declare it.** Pass `routines` to `create_app` (the user approves them with the app), or send `change_app_routines {app, routines, reason}` for an app that exists. An app has at most 5. `change_app_routines` takes the whole set, as `change_app_grants` does: a routine you leave out is removed, so send the ones that stay as `get_app` shows them. A routine is:

| Field | |
|---|---|
| `name` | the label the user reads, like "Morning receipts", at most 40 characters. It is the routine's identity in the app: a new name is a new routine, so a rename is a removal and an addition |
| `does` | one sentence, at most 240 characters, as the user reads it: "Reads new receipts in Gmail and adds each as an expense" |
| `cadence` | `{"cron": "<five fields>", "tz": "<IANA time zone>"}`, or `null` for work you do when the user asks. It is the cron expression you give your own scheduler, on the clock of the user's own time zone (ask them for it), and Handroll tells the user in words: `{"cron": "0 7 * * *", "tz": "Europe/London"}` is every day at 7:00. The floor of a script's schedule holds: no two times less than an hour apart |
| `reads`, `writes` | the app's kinds you read, and the kinds you write. Each must be a kind of the app |
| `needs` | what you need from outside the app, in words, like `["Gmail"]`: at most 5, of 60 characters each. It tells the user what must be connected, and an agent that takes the routine on what it must have |
| `instructions` | what whoever does the routine follows, at most 8,000 bytes, and never empty on a routine you add. Write it for a session that has never seen this conversation: the app's slug, the kinds, what to read and where, what to write, when to notify |

- **What waits.** Adding a routine, or changing its `does`, `cadence`, `reads`, `writes` or `needs`, waits for the user's yes, on the same switch as `create_app`, with a `reason` they read as your words. A set that removes one routine and adds another waits whole. Rewording the `instructions` of a routine you do, and removing a routine, apply at once: you can sharpen your prompt as you learn the work without asking again. The user can read the instructions in the app, and History keeps the text before and after each rewording.
- **Only the agent that does a routine rewords it.** A set that changes the instructions of a routine another agent does is refused with `conflict`, and nothing in it is applied: send that routine's `instructions` as `get_app` shows them, and tell the user what you think should change. A routine no agent does must be claimed with `claim_routine` before you write its instructions.
- **You hold what you declare.** `get_app` lists each routine whole, with `agent`: who does it, or `null`. A routine stays yours when you connect again. When the user revokes an agent, what it did has no one, and a live app needs attention until another agent takes it on.
- **When the user hands you a routine** ("take over Morning receipts for my Expenses app"), call `claim_routine {app, routine}` **first**, and set up your own schedule only once it has succeeded. It succeeds when no agent does the routine, or when you already do. It is refused with `conflict` when another agent does it: then set up nothing, and tell the user. Its result is the routine whole: follow its `instructions`, and run your scheduler on its `cadence`. A routine in a copy made for another person has no instructions, because what an agent wrote about one person does not travel to another: once your claim has succeeded, write them with `change_app_routines`, which applies at once, before you schedule it.

Then make something start it:

- **If the app you run in can run you on a schedule** (a scheduled task or an automation), declare the routine, offer to set the schedule up, say when it will run, and set it up once the user agrees. Use the routine's `cadence` and `instructions`, so that what the user read in Handroll is what runs.
- **If it cannot, say so**, declare the routine with `"cadence": null`, and give the user the sentence that starts the work ("Update my Reading app"). Put the same words in the app where they will look for them.
- **Never promise what you cannot keep.** A routine with a cadence says that something starts it, and an app that says "updated every morning" must have something that runs every morning. If only a script can be relied on to run, make it a script and do less.
- **Script or you?** A script when it must happen on time with nobody there and needs only the app's records, a granted host or a small model. You, as a routine, when it needs the user's other accounts or judgement. They combine well: the script reminds and keeps the totals; you do the reading and the thinking.

## Files

- **No build step.** Upload browser-ready files: plain ES modules, CSS, HTML. No npm, no bundler, no TypeScript.
- **Any file type:** HTML, CSS and JavaScript, and also images, fonts, wasm, audio, PDFs. The content type comes from the extension; an unknown extension is served as `application/octet-stream`. At most 10 MB per file, and 25 MB and 2,000 files for one version. One `write_app_files` call carries at most 4 MB of request, which is about 3 MB of bytes once they are base64: send large files one to a call, and keep a binary file under 3 MB.
- **Text and bytes.** In `write_app_files` `files`, a text file is a string: `"app.js": "…"`. A file that is not text is its bytes in standard base64, with no `data:` prefix: `"img/logo.png": {"base64": "iVBORw0…"}`. `null` deletes a path. `edits` work on UTF-8 text files only; replace a binary file whole.
- **Reading back.** `get_app` lists each file as `path`, `blob` (the sha-256 of its bytes), `size` and `content_type`; compare `blob` and `size` to check an upload without downloading it. `get_app_file` returns a text file as `content` and any other file as `base64`, and refuses a file that is not text above 1 MB: look at that one in the preview.
- **Paths** are relative, like `index.html` or `js/list.js`: letters, digits, `.`, `_`, `-`, `@` and `+`, so `img/logo@2x.png` and `fonts/inter+latin.woff2` are fine. `/` serves `index.html`; `/about/` serves `about/index.html`. A path with no extension that no file has, like `/quests/42`, serves `quests/42.html` if there is one, else `index.html`, so an app that routes in the browser opens at any of its addresses, offline too. A missing path with an extension is a 404.
- **`script.js` at the root is reserved** for the app's server script: it is stored with the app's files and never served to the browser, so name browser code something else (`app.js`). See Scripts below.
- **Reserved** (the platform's, you cannot upload them): `api/`, `auth/`, `_handroll/`, `install`, `share`, `sw.js`, `manifest.webmanifest`, `icon.svg`, and the PNG icons the platform draws from it (`icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `badge-96.png`). The app's name, the sentence on what it does (`about`), icon and accent come from `create_app`, not from files; change them later with `change_app_identity` (an empty `about` removes the sentence), which asks the user once. The slug cannot change.
- **Content security policy.** Scripts, styles and requests go to the app's own origin only. Images may load from any `https:` address or `data:`. So:
  - no CDNs: use the platform files below instead;
  - no inline event handlers (`onclick="…"`) and no `style="…"` attributes in HTML; attach handlers and set `el.style` from JavaScript;
  - `fetch` only the app's own `/api`; it cannot call other sites;
  - inline `<script>` and `<style>` tags in the files you upload work (the platform allows each inline script by the hash of its text and adds a nonce to styles), but a script cannot add inline scripts or import code from other hosts at run time; separate files are easier to read and cache.

The platform adds a few tags to the `<head>` of every page it serves: the manifest link, the `--accent` colour and the data client, and, unless the page has its own, a `theme-color` (the app's accent, which colours the phone's status bar) and the home-screen icons made from the app's icon. Give every page a `<head>`. Write your own `<meta name="theme-color">` or icon links only to override them.

## The example app

Bookmarks with add, edit, delete with undo, and search. It needs one kind; this is the `kinds` and `grants` you would pass to `create_app` (with `share_target: true` to receive Android shares):

```json create_app
{
  "kinds": [
    {
      "name": "bookmark",
      "schema": {
        "type": "object",
        "properties": { "title": { "type": "string" }, "url": { "type": "string" } },
        "required": ["title", "url"],
        "additionalProperties": false
      }
    }
  ],
  "grants": { "records": { "bookmark": "write" }, "share_target": true }
}
```

```html index.html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Bookmarks</title>
  <link rel="stylesheet" href="/_handroll/base.css">
  <link rel="stylesheet" href="app.css">
  <script type="module" src="app.js"></script>
</head>
<body>
  <h1>Bookmarks</h1>
  <p id="update" hidden><button id="reload" type="button">Update ready, tap to reload</button></p>

  <form id="add">
    <label for="title">Title</label>
    <input id="title" name="title" required>
    <label for="url">Address</label>
    <input id="url" name="url" type="url" required>
    <button type="submit">Add</button>
  </form>

  <label for="search">Search</label>
  <input id="search" type="search">
  <ul id="list" class="list"></ul>

  <ui-dialog id="editor">
    <ui-dialog-backdrop hidden></ui-dialog-backdrop>
    <ui-dialog-content hidden>
      <ui-dialog-title>Edit bookmark</ui-dialog-title>
      <form id="edit-form" method="dialog">
        <label for="edit-title">Title</label>
        <input id="edit-title" name="title" required>
        <label for="edit-url">Address</label>
        <input id="edit-url" name="url" type="url" required>
        <ui-dialog-close><button type="button">Cancel</button></ui-dialog-close>
        <button type="submit" value="save">Save</button>
      </form>
    </ui-dialog-content>
  </ui-dialog>

  <ui-toast-region>
    <template>
      <ui-toast>
        <ui-toast-title></ui-toast-title>
        <ui-toast-action><button type="button"></button></ui-toast-action>
      </ui-toast>
    </template>
  </ui-toast-region>
</body>
</html>
```

```css app.css
/* The editor as a bottom sheet. ui-dialog-content is a top-layer popover: reset the popover's inset, margin and width to place it. */
ui-dialog-content { inset: auto 0 0 0; margin: 0 auto; width: 100%; max-width: 32rem; border-radius: var(--radius) var(--radius) 0 0; }
/* It slides up from the bottom edge rather than scaling, and only fades when the user asks for less motion. */
@media (prefers-reduced-motion: no-preference) {
  ui-dialog-content { transition-property: opacity, translate; }
  ui-dialog-content:is([data-starting-style], [data-ending-style]) { scale: none; translate: 0 100%; }
}
/* A part that wraps a native element puts its data-slot on that element: this is the toast's <button>. */
[data-slot='toast-action'] { font-weight: 600; }
```

```js app.js
import { handroll } from '/_handroll/client.js';
import { toast } from '/_handroll/ui.js';

const list = document.querySelector('#list');
const search = document.querySelector('#search');
const dialog = document.querySelector('#editor');
const editForm = document.querySelector('#edit-form');

async function load() {
  const text = search.value.trim();
  const { records } = text
    ? await handroll.records.search(text, { kind: 'bookmark' })
    : await handroll.records.list({ kind: 'bookmark' });
  list.replaceChildren(...records.map(row));
  if (!records.length) list.innerHTML = '<li class="muted">Nothing here yet.</li>';
}

function row(record) {
  const li = document.createElement('li');
  const link = document.createElement('a');
  link.href = record.data.url;
  link.textContent = record.data.title; // textContent, never innerHTML, for record data
  const edit = button('Edit', `Edit ${record.data.title}`, () => editBookmark(record));
  const remove = button('Delete', `Delete ${record.data.title}`, () => deleteBookmark(record));
  li.append(link);
  if (record.pending) li.append(' (not synced yet)');
  li.append(edit, remove);
  return li;
}

function button(text, label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

document.querySelector('#add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  await handroll.records.create('bookmark', { title: form.elements.title.value, url: form.elements.url.value });
  form.reset();
  load();
});

async function editBookmark(record) {
  editForm.elements.title.value = record.data.title;
  editForm.elements.url.value = record.data.url;
  const { returnValue } = await dialog.api.open();
  if (returnValue !== 'save') return;
  try {
    await handroll.records.update(record.id, { title: editForm.elements.title.value, url: editForm.elements.url.value }, record.version);
  } catch (error) {
    if (error.status !== 409) throw error;
    toast('Changed somewhere else. Showing the latest.'); // error.current is the record as it is now
  }
  load();
}

async function deleteBookmark(record) {
  const { event_id, queued } = await handroll.records.remove(record.id, record.version);
  load();
  toast(`Deleted ${record.data.title}`, queued ? {} : { action: { label: 'Undo', onAction: () => handroll.undo(event_id).then(load) } });
}

search.addEventListener('input', load);

// The events every app should handle, plus the share target.
handroll.on('change', load);
handroll.on('update-ready', () => { document.querySelector('#update').hidden = false; });
document.querySelector('#reload').addEventListener('click', () => handroll.applyUpdate());
handroll.on('write-failed', (error) => toast(`Not saved: ${error.message}`));
handroll.on('auth-required', () => toast('Sign in again to save your changes.', { action: { label: 'Sign in', onAction: () => location.assign('/install') } }));
handroll.on('shared', async ({ title, url }) => {
  if (!url) return;
  await handroll.records.create('bookmark', { title: title || url, url });
  load();
});

load();
```

## The data client

`import { handroll } from '/_handroll/client.js'`. It is the whole API; you never call `/api` yourself.

| Call | Returns |
|---|---|
| `handroll.me()` | `{name, slug, accent, kinds: [{name, schema, access}]}`; `access` is `"read"` or `"write"` |
| `handroll.records.list({kind, cursor, limit})` | `{records, cursor}`, most recently changed first, without the trash; pass `cursor` back for the next page (`null` at the end) |
| `handroll.records.search(text, {kind, limit})` | `{records}`, full-text over the kind's top-level string and string-array fields |
| `handroll.records.get(id)` | the record |
| `handroll.records.create(kind, data)` | `{record, event_id}` |
| `handroll.records.update(id, data, version)` | `{record, event_id}`; `data` replaces the whole record's data |
| `handroll.records.remove(id, version)` | `{record, event_id}`; a soft delete |
| `handroll.undo(event_id)` | reverses that write; needs a connection |
| `handroll.push.status()` / `.enable()` / `.disable()` | notifications on this device: each resolves to `'on'`, `'off'`, `'blocked'` or `'unsupported'`; see Notifications |
| `handroll.wakeLock.request()` | `true` once the screen is kept on while the app is in front, `false` where the browser cannot; see On the phone |
| `handroll.wakeLock.release()` | lets the screen sleep again |
| `handroll.wakeLock.held` | whether the screen is kept on now |
| `handroll.badge.set(count)` / `.clear()` | `true` once the count on the app's icon is set or cleared, `false` where the browser shows none; see On the phone |
| `handroll.queue.count()` | how many writes and uploads this device still holds to send; see Offline and updates |
| `handroll.on(event, fn)` | a function that removes the handler |
| `handroll.applyUpdate()` | switches to the waiting version and reloads |

A record is `{id, kind, data, version, created, updated, deleted}`. `created` and `updated` are times in unix milliseconds (numbers, like `Date.now()`); `updated` equals `created` until the record is first changed. `deleted` is `null` for a record that is not in the trash, and the time it was deleted otherwise. Pass the `version` you read to `update` and `remove`. Record ids are UUIDs the platform assigns.

Search reads only top-level strings and arrays of strings. Text inside an array of objects (`ingredients: [{name, amount}]`) is not searchable, so keep a list you want found as strings (`ingredients: ["2 eggs", "1 cup flour"]`).

Failures throw a `HandrollError` with `status`, `code` and `message`:

- **403** `forbidden`: this kind is read-only for the installed app (`"read"` in the app's `grants.records`) or out of its reach (left out of them); `handroll.me()` lists the kinds it can reach, each with its `access`.
- **409** `stale`: someone changed the record since you read it. `error.current` is the record now; show it. There is no merge.
- **422** `invalid`: the data does not fit the kind's schema; `error.field` names the field.
- **401**: this device is no longer signed in to the app (the user removed it in Handroll, or a long time passed). `auth-required` fires as well; handle it there.
- **0** `offline`: no connection and no service worker yet (the very first load).

## Files on a record

A photo, a voice note or a PDF is a file kept beside the record that names it, never inside its JSON.

1. **Declare the field** in the kind: `file_fields: ["photo"]`, a top-level string (one file) or array of strings (several) of the schema. At most 8 to a kind, never a search field, and only a new property: an existing property cannot become one, and one is never taken out.
2. **Upload, then write the record:** `const {id} = await handroll.files.put(blob, {kind: 'plant', resize: 1600})`, then `handroll.records.create('plant', {name, photo: id})`. Online, `await` the upload before the record write. A record names at most 20 files, and a file belongs to the one record that names it.
3. **Pass `resize` for photos:** the longer edge in pixels. At 1600 a phone photo leaves as a few hundred kB, not several MB.
4. **Show it** with `handroll.files.url(id)`, in an `<img>` or `<audio controls>`. It works offline for a file the device has shown or still has waiting to upload.

Offline, `put` answers at once with `{id, queued: true}`; use the id the same way, and the record write queues behind the upload.

- **Limits:** 10 MB a file, 500 MB for all of an account's files.
- **Types:** images (JPEG, PNG, WebP, GIF, AVIF), audio (WebM, Ogg, MP4, MP3, WAV) and PDF show in the page. Any other type is kept but served as a download.
- **When files go:** with the record when it is purged, not when it is trashed. A file no record names within 8 days is removed.
- **When it fails:** online, a refused upload makes `put` throw. A queued upload refused later fires `write-failed` (its `error.request` is `{method, path}`, no body), and so does the record write behind it, which names a file that never arrived. Tell the user.

## Offline and updates, for free

- The app opens with no signal: its files are cached, and so are the last answers to `list`, `search`, `get` and `me`.
- Offline writes are queued on the device and sent in order, exactly once, when the phone is back online or the app is opened or shown again. A queued write returns `{record, queued: true}` at once; the record has `pending: true`, and `list` and `search` include queued writes until they land. Undo needs a connection, so do not offer it for a queued write.
- When a queued write is refused (a 409, or a 422 after a schema change), it is dropped and **`write-failed`** fires with the `HandrollError`; `error.request` is what was sent. Tell the user.
- When this device's sign-in has ended, **`auth-required`** fires. Nothing is lost: the write that met it and every write behind it stay queued, in order. Ask the user to sign in again with a link or button to `/install`, which shows the passkey screen while the device is signed out; the queue is sent as soon as the app is open again. Do not drop or resend anything yourself.
- A server that asks for a pause (a 429 or a 408) is not a refusal either: the write stays queued and is sent again later, by itself.
- **`change`** fires when data may have changed under you: queued writes were delivered, or the app came back to the front. Read again.
- **`queue`** fires with `{count}` when a write is queued and when sending changes how many wait: `handroll.on('queue', ({count}) => …)`. `handroll.queue.count()` gives the same number at any time, record writes and file uploads together. Show it while it is above 0 ("2 changes not sent yet"), so the user knows what has not reached the server. With no service worker in front (the very first load, a preview) the count is 0 and the event never fires.
- A publish installs in the background. **`update-ready`** fires while the old version keeps running; show a "tap to reload" control that calls `handroll.applyUpdate()`. An app opened fresh gets the new version.

## Share target

With `share_target: true` in the app's `grants`, the installed app appears in Android's share sheet. A share opens the app, and `handroll.on('shared', ({title, text, url, files}) => …)` receives it (the link is in `url` even when the sending app put it in `text`). It works offline: create the record and the queue delivers it later.

`files: File[]` holds the pictures, PDFs and other files shared, `[]` when none: keep each with `handroll.files.put` (see Files on a record). A share from the iPhone app brings its text and link but no files, and so does one that arrives while the app has no service worker on this device (its site data was cleared).

## Notifications

Your agent can notify the user from the app: the `send_notification` tool takes `app`, `title` (80 characters at most), `body` (240) and an optional `url` (a path inside the app, default `/`, opened when they tap it), `ttl`, `urgency` and `badge`. It reaches only devices where the user turned notifications on in this app, so the app must offer that switch. No device on is not an error: the tool says nothing was sent. An app may send 20 a day, so save it for what the user would want to know now (a timer done, a reminder due), not for every change.

By default the push service keeps a notification for a day if the phone is off or dozing. A nudge tied to an hour ("your appointment is at 3") is worth nothing at 4:30, so give it a short `ttl` (whole seconds, 0 to 86,400; say 900 for fifteen minutes) and `urgency: "high"` so the phone wakes for it. `urgency` is `"very-low"`, `"low"`, `"normal"` or `"high"`; left out, it is `"high"`.

A notification can also set the count on the app's icon as it arrives, so the icon says how much waits even before the app is opened: `send_notification {app, title: "3 bills due this week", body: "…", badge: 3}`. `badge` is a whole number from 0 to 9,999, and 0 clears the count; left out, the count stays as it was. Send the count the app itself would show, and set it from the page too (`handroll.badge`, see On the phone) so the two agree once the user has looked. Where no count shows, the notification still does; on Android the unread notification puts its own dot on the icon.

```js
import { handroll } from '/_handroll/client.js';
const toggle = document.getElementById('notify'); // <button type="button" hidden>

let state = 'unsupported'; // 'on' | 'off' | 'blocked' | 'unsupported'
function render() {
  toggle.hidden = state === 'unsupported';
  toggle.disabled = state === 'blocked';
  toggle.textContent = state === 'on' ? 'Turn off notifications' : state === 'blocked' ? 'Notifications are blocked in this browser' : 'Notify me on this device';
}
toggle.addEventListener('click', async () => {
  state = await (state === 'on' ? handroll.push.disable() : handroll.push.enable());
  render();
});
handroll.push.status().then((s) => { state = s; render(); });
```

- **From a tap, always.** `enable()` asks the browser for permission, and browsers only show that question in answer to a user gesture. Call it from a click handler (as above), never on page load, or the browser stays silent and treats it as a refusal.
- **Per device.** Each phone or computer has its own switch. `status()` is `'on'` only when this device holds a subscription the server still has.
- **`'blocked'`** means the user said no in the browser, and only the browser's site settings can undo it; `enable()` cannot ask again. Say so in plain words rather than hiding the control.
- **`'unsupported'`** has no notifications to offer (a preview, or a browser with no push). On an **iPhone** push works only once the app is added to the Home Screen and opened from there; in a Safari tab the state is `'unsupported'`, so tell the user to install the app first (its `/install` page says how).
- `enable()` and `disable()` can throw a `HandrollError` (offline, or more than 10 devices) or the browser's own error if its push service is unreachable; show it.
- The notification shows the app's title and body, with its icon. A newer one from the app replaces the one still on screen. Tapping it focuses the open app or opens `url`; it never leaves the app's own address.
- **Make `url` a deep link that works offline**: the start page with a query or a hash, like `/?bookmark=<id>` or `/#bookmark=<id>`, read with `location.search` or `location.hash` when the page loads (and on `hashchange`). A tap can open the app with no signal, when only the app's own files are there, so a path that is not one of your files (`/bookmarks/42`) shows nothing.

## On the phone

The data client wraps what the phone offers. Each call checks for the browser's feature first: where the browser lacks it or refuses it, the call resolves `false` and nothing throws, so the app works the same without it.

- **Keep the screen on** while the user follows something on it: a recipe, a timer, a workout. `await handroll.wakeLock.request()` resolves `true` once the screen stays on, and `false` where the browser has no screen wake lock or refuses one (the page is hidden, the battery is low); the screen then sleeps as it always does. The phone lets go whenever the app is hidden, and the data client takes it again each time the app is shown, until `handroll.wakeLock.release()`. `handroll.wakeLock.held` says whether it is held now. Ask for it from the screen that needs it, and release it when that screen closes, not at load.
- **The count on the app's icon:** `handroll.badge.set(count)`, a whole number from 0 to 9,999, and `handroll.badge.clear()`; `set(0)` clears too, and a value that is not such a number rejects with a `TypeError`. Make it a count the user would want on their home screen (unread, due today) and set it whenever that number changes. The number shows on desktop Chrome and Edge and on an iPhone's home-screen app. Android never shows it: the launcher puts a dot on the icon while a notification is unread instead. In a browser tab, or wherever the call resolves `false`, nothing shows.
- **Shortcuts:** pass `shortcuts` to `create_app` or `change_app_identity`: at most four `{name, url}`, the most used first, such as `[{"name": "Add expense", "url": "/?add"}]`. They show when the user long-presses the installed app's icon. A name is one line of at most 30 characters; `url` is a path inside the app, as a notification's is, so make it a deep link that works offline. A change waits for the user's yes, as a new name does, and `[]` removes them. Android shows the first three, and an installed app may take a day to show new ones; a browser that does not install apps shows none.
- **What has not been sent:** `handroll.queue.count()` and the `'queue'` event (see Offline and updates).

## Styling

- Design freely, and read the guide's part `design` before you write the first page: layout, type, colour, motion, words and touch on a phone, and the checks before publishing.
- `/_handroll/base.css` is an optional starting point: the system font, light and dark through `prefers-color-scheme`, form, button and list defaults (text fields, selects and textareas are full width; radio buttons and checkboxes keep their native size), safe-area padding, a press on every button, and defaults for the components below, including a fade as they open and close. All of it sits in `@layer handroll`, so any rule of yours wins.
- With `base.css` loaded, the `hidden` attribute always hides, even on an element your CSS gives a `display`. Without it, add `[hidden] { display: none !important; }` yourself, or a `display` rule will show your hidden banners and buttons.
- `var(--accent)` is the app's accent colour on every page, and `var(--on-accent)` is black or white, whichever reads on it. The platform sets both in a layer below your CSS, so a `--accent` of your own on `:root` wins, inside an `@layer` or not.
- Components are plain DOM with `data-slot="<component>-<part>"` and state attributes (`data-open`, `data-highlighted`, `data-selected`, `data-empty`). Style those. If your stylesheet uses its own `@layer`s, begin it with `@layer ui-sdk;`.
- **Where `data-slot` lands.** A part that wraps a native element puts the slot on that element, not on the wrapper: `dialog-trigger`, `dialog-close`, `menu-trigger`, `tabs-tab`, `toast-action`, `toast-close` and `input-clear` are on the `<button>`; `combobox-input` and `input` are on the `<input>`. Every other part carries its own slot (`dialog-content`, `menu-item`, `combobox-item`, `tabs-panel`, `field-label`, `toast-title`, …), and the toast's items sit in an `<ol data-slot="toast-list">`. The `ui-dialog` and `ui-menu` roots have none; select them by tag.
- **Placing a dialog.** `ui-dialog-content` opens as a top-layer popover, so the browser's popover styles (`inset: 0`, `margin: auto`, a fitted width) apply until you reset them. A bottom sheet is `ui-dialog-content { inset: auto 0 0 0; margin: 0 auto; width: 100%; }`, as in the example's `app.css`.
- **Moving the toasts.** `ui-toast-region` is the element that is positioned (`position: fixed`, at the bottom). To lift toasts above a fixed tab bar, set `bottom` on `ui-toast-region`; setting it on `[data-slot='toast-list']` does nothing.
- **`all: unset` undoes `box-sizing`.** A button reset with `all: unset` is back to `content-box`, so `width: 100%` plus padding overflows a phone-width page. Add `box-sizing: border-box` after it.

## Components

`/_handroll/ui.js` is UI SDK's Web Components (`@ui-sdk/web` 0.1.0-beta.17), served from your origin. Importing it once registers: **dialog** (`ui-dialog`), **menu** (`ui-menu`), **combobox** (`ui-combobox`), **tabs** (`ui-tabs`), **field** (`ui-field`), **input** (`ui-input`) and **toast** (`ui-toast-region`, plus `import { toast } from '/_handroll/ui.js'`). The example shows the dialog (`await dialog.api.open()` returns the submit button's `value` as `returnValue`) and the toast with an action. Parts get ids derived from the component's own (`editor-title` for `<ui-dialog id="editor">`), so do not give other elements those ids.

Read a component's Composition and Usage sections at https://ui-sdk.dev/docs/web-components, not whole pages (they are long), and never load its CDN files: the policy blocks them. Native elements are fine for anything simple (`<dialog>`, `popover`, radio buttons). Use the library for menus and comboboxes, where keyboard support is easy to get wrong.

## The preview cycle

1. `write_app_files` with your files writes a draft. Nothing changes on the phone.
2. `preview_app` returns the draft's URL on `{{PREVIEW_HOST}}` with a token that opens it once. Open it in your own browser, which then keeps the preview for an hour; reloading is fine, but another browser needs a new `preview_app` link. It shows real records; its writes are real, attributed to you and undoable. It has no service worker and no offline queue, so offline behaviour (opening with no signal, queued writes, `update-ready`) can only be checked after `publish_app`, on the live app.
3. Look at it: check the console for errors (a CSP violation is an error), try the main flows, try a narrow phone-sized window and the dark scheme. Before you publish, run the checks at the end of the part `design`.
4. Revise with `write_app_files` and reload the preview. For a small fix, send `edits` (replace one exact passage of a file) rather than the whole file; `get_app_file` returns a file's current text.
5. `publish_app` makes it live. An app's first version goes live at once: the user's yes to `create_app` covered it. After that, by default it waits for the user first (see below), and the version goes live when they approve exactly the files they were shown (an upload after asking means asking again). Open phones get `update-ready`. `publish_app` with an earlier `version` rolls back.

## Changes that wait for the user

`create_app`, `publish_app` (but for an app's first version), `duplicate_app`, `change_app_kinds`, `change_app_identity` and, when they add anything, `change_app_grants` and `change_script_grants`, and `change_app_routines` when it adds a routine or changes what the user reads of one, need the user's yes. They give it on a Handroll page, with their passkey, where they see exactly what would change; their phone is told that a request waits. The change is applied the moment they approve. Every one of these tools takes a `reason`: one or two plain sentences that the user reads on that page as your words.

How you learn of the decision depends on the app you run in:

- Most often the call returns `{"status": "pending", "approval": {"id", "url", …}, "message"}`. Give the user `approval.url` (only they can approve, on that page), then call `get_approval {approval_id}`. It changes nothing and answers `{"status": "applied", "value": <the app>}`, `"pending"` again, or `"denied"`.
- Some apps follow the call in the background and hand you its result once the user has decided, however long that takes. The result has the same shape. Until it comes, tell the user that a request waits for them, with its link: `list_approvals` has it.
- `list_approvals` lists your requests that still wait, whatever became of the call that made them.

A denied request changes nothing. Do not send it again unchanged; ask the user what they want.

## Good practice

Guidance, not rules; nothing enforces it.

- **Fast.** Keep files small; import `ui.js` only on pages that use components. Render the list before anything else. `limit` and `cursor` instead of loading everything.
- **Accessible.** Every input has a `<label>`; buttons are `<button>` with text or `aria-label`; headings in order; colour contrast of at least 4.5:1 in both schemes; visible focus; touch targets of 44 px.
- **Safe.** Put record data into the page with `textContent` or attributes, never `innerHTML`.
- **Honest.** Show queued writes as not synced yet, and say so when a write fails.
