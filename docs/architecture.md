# Handroll: architecture

How the pieces fit together, and the security model. Records and tables are in [data-architecture](data-architecture.md), the path from an ask to an installed app in [app-flow](app-flow.md), connecting each agent in [connect-your-agent](connect-your-agent.md), and the super app's screens in [super-app](super-app.md). Hosts: `src/host.ts`; types, core signatures and limits: `src/contract.ts`. `example.com` stands for the domain a Handroll is deployed on.

## The idea

One Cloudflare Worker keeps your records and hosts small apps over them. Your own agent (Claude, ChatGPT or Gemini, on your subscription) creates each app, writes its front end and fills it with records over MCP. You approve what the app may store, then install it on your phone.

- **Record:** something you keep (a bookmark, a recipe). Lives in D1, owned by you.
- **Kind:** the JSON Schema for a type of record, belonging to exactly one app.
- **App:** a name, an icon, its kinds, what the phone may read and write, and front-end files written by an agent. Served on `<slug>--<username>.example.com`.
- **Super app:** on `example.com` itself. You browse apps, approve changes, connect agents and undo things there. Its ask boxes save what you want in your own words and hand it to your agent; Handroll calls no model to build anything.

The target user is a Notion power user, not a developer. It runs on Android, iPhone and desktop browsers. The example apps in `examples/` are entries on Explore, or a start for an agent through `get_example`.

```mermaid
flowchart LR
  subgraph Clients
    SA[Super app on example.com]
    MA[Mini apps on example.com subdomains]
    AG[Agents over MCP at example.com/mcp]
  end
  W[One Worker: records API, MCP server, app hosting]
  D1[(D1: records, kinds, apps, events)]
  KV[(KV: agent OAuth grants)]
  R2[(R2: app files, files on records)]
  SC[Scripts, each in its own sandbox]
  SA --> W
  MA --> W
  AG --> W
  W --> D1
  W --> KV
  W --> R2
  W --> SC
```

What the Worker sends out, and to whom: [data-architecture](data-architecture.md#where-things-are-stored). Agents fetch web pages in their own harness and write records.

## Data

Stores, tables and the write path: [data-architecture](data-architecture.md). Before touching code:

- **One D1 database** for everyone, every row told apart by owner.
- **R2** holds app files once each under their sha-256 (`blobs/<hash>`), deleted by the cron 31 days after no version of any app names them, and files on records one object each under `att/<owner>/<id>`, never shared, so deleting a file deletes its bytes.
- **Agent OAuth grants** live in Workers KV, where the OAuth library keeps them; a revoked agent may keep working for about a minute while KV catches up. App tokens and sessions are in D1 and revoke at once.
- **Few D1 calls per request.** D1 runs one statement at a time and charges each call a fixed overhead. An app host reads the app, the token and the app's access in one batch, and keeps a published app's row (or that an address has none) for 10 seconds in each Cloudflare location, so most requests read only the token and the access. A record write is one batch with its guards. Quotas read `record_totals`, a running total kept by triggers. A test fails if a hot route gains a call, or a statement that grows with the owner's records.
- **Paid plans** set accounts' limits where `BILLING` is on.
- **Product counters** go to Workers Analytics Engine (`src/core/counters.ts`), never awaited, so counting cannot fail a request.

## Records API

Each app calls `/api` on its own host. The checks and the one-batch write are in [data-architecture](data-architecture.md#the-write-path). From the app's side:

| Answer | Meaning |
|---|---|
| 403 | The kind is outside the app's grants |
| 422 | The write fails the kind's schema; the answer names the field |
| 409 | The edit named a stale version; the answer carries the current record. No merge screen |
| 429 | A rate limit or the daily history cap; the device keeps the write queued |

**Offline.** The service worker replays queued writes in order, keeping each until answered. A network failure, 5xx, 401, 408 or 429 is retried, holding back later ones. A 401 also tells the app `auth-required`. Any other 4xx, or a write over 7 days old (`expired`), is dropped and reported. The queue flushes on Background Sync (Chrome's retry: 300 seconds), when the app opens, comes online or shows, and, while open, 5 seconds after failing, doubling. While someone else is signed in, a write known to be another person's is neither sent nor shown.

**Whole kinds.** Not in the data client yet. The worker keeps a kind asked for, and asks `GET /api/changed` what changed since its mark, which names person, app, kind and last event. When that no longer fits (a restored database, over 1,000 changes) the kind comes afresh. A 401 drops all. Pages stay text: 20 MB opens in 0.9 s, IndexedDB rows in 3 s.

### Files on records

A kind's `file_fields` name the properties that hold file ids. A page uploads a file, then writes the record that names it. Rules: `src/core/files.ts`; storage: [data-architecture](data-architecture.md#files-on-records).

| Step | What happens |
|---|---|
| Upload | `PUT /api/files/<id>?kind=<kind>`, the id a UUID the page makes. Needs `content-length` (411) of at most 10 MB (413) and write access to the kind; counts against the write rate. 201 new, 200 same bytes again, 409 other bytes. A type outside `ATTACHMENT_TYPES` is kept as `application/octet-stream` |
| Claim | A record write naming a stored file sets the file's record in the same batch. A missing, unstored, other-kind or taken file is a 422 naming the field |
| Read | `GET` or `HEAD /api/files/<id>` needs read access to the kind; anything else is a 404. Immutable private cache, `default-src 'none'; sandbox`, `nosniff`; types not shown inline are downloads. One byte range is a 206 |
| Offline | Uploads join the write queue, so a file is sent before the record that names it (202 `{queued, at}`). Files read online are cached, at most 200 |

## Apps

An app's front end is HTML, CSS and JavaScript an agent uploads, free in layout and design.

- **No build step.** Browser-ready files of any type, at most 25 MB a file and 50 MB and 2,000 files a version, served from R2 through the cache, a range as 206. **Expo web exports** (alpha, not in the guide) are the exception, pushed with git; the host serves extensionless paths as `<path>.html` or `index.html`.
- **`script.js` at the root** is the app's script (see Scripts). Versioned with the files, never served.
- **Platform-served files** on every app origin: the data client (records, search, offline queue, undo, sign-in), a base stylesheet, and the component library, UI SDK's `@ui-sdk/web`, pinned to an exact version because it is a beta. Its components are plain DOM, no shadow roots, and run under the app's content security policy, given its `csp-nonce` meta tag.
- **Draft and live.** `write_app_files` writes a draft. `publish_app` opens it first and refuses one that does not start; with no browser free, it goes unchecked. It waits by default, pinned to the reviewed files, except a first version; a new `script.js` with hosts, or agents kept out, always wait. Rollback [publishes](app-flow.md#6-publish) an earlier version.
- **Preview.** A draft is served on `<slug>--<username>--preview.example.com`, a separate origin, so it cannot disturb the installed app's cache or queue. Without a run cookie that asks for a worker, a browser gets one that removes itself, so none keeps a draft. The preview token lasts an hour, covers one app and acts as the agent that asked, on the app's **scratch**: the owner's records answer it 404. A scratch (`src/core/scratch.ts`) starts as a copy of the app's newest records, or empty, and goes when the app is published or after 7 unused days ([limits](data-architecture.md)). A dry run and the record tools with `preview: true` use it too, and wake no script. `run_preview` runs the draft in the platform's browser (`src/core/browser.ts`, `src/core/play.ts`; Cloudflare Browser Run, 390 by 844), discarded after the run. A play with an `offline` step gets the platform's service worker over the draft's files, and `{offline}` cuts the network for page and worker. The answer is the console, a sheet of frames and a check page's result (a title set to `pass: ...` or `fail: ...`; an uncaught error fails). The page then opens at 320, 700 and 1280 pixels, unable to write, to find sideways scrolling. A draft that asks for WebGL is run once more in a lab session that draws it in software: 10 to 39 frames a second in 3D (Dec 17, 2026).
- **Platform-owned paths:** the web manifest, the service worker, `/install`, `/api`, `/share`, the icons and `/.well-known/assetlinks.json`.
- **Camera, microphone and location.** An app holds each only if its `grants` say so ([approvals](#approvals)). Each page's `Permissions-Policy` names only those. Safari and Firefox ignore it, so a guard script refuses. What escapes both: a window the page opens, a `blob:` page in its tab, a page written into its offline copy, in those two any frame. Removing a grant leaves the browser's own permission. An installed app changes with its next update.
- **Share target.** An app opts in with the `share_target` grant. Shares arrive as a multipart `POST /share`, which the service worker keeps and hands to the data client, which emits `'shared'`. 
- **Home screen widget.** The `widget` grant names which records show (by one field's value), two of their fields and the one change a tap makes. The phone gets 20 lines of text and sends back a record's id (`src/core/widgets.ts`), never the grant, so a change holds at once.
- **Shortcuts.** Up to four `{name, url}` shortcuts on the icon, approved like a new name.
- **Phone APIs.** The data client has `handroll.wakeLock`, `handroll.badge` and `handroll.queue` (pending writes and a `'queue'` event). Where a browser lacks one, it answers `false` or 0.
- **Icons.** The agent's SVG is `/icon.svg`, rendered to the PNG sizes manifests and Android need with resvg-wasm on a miss and cached under a hash of size, frame and icon. One too costly to draw is refused (`checkNewIcon`).

**Routines** are work an agent keeps doing for an app: at most 5 an app, each with a sentence, a cadence, the kinds it reads and writes, and instructions. Handroll stores them and runs none; a routine is not a grant. Only the agent that does one may reword its instructions; `claim_routine` takes one no agent does, after a copy, a revoke or the owner's release. An agent's visit to the app counts for its routine closest in time; one unvisited 26 hours after a time it missed is marked behind (`src/core/behind.ts`) and the owner told once.

A slug is 2 to 31 lowercase letters and digits starting with a letter, never a hyphen. `src/host.ts` reserves a few (`www`, `api`, `mcp`), and slugs are unique per owner.

### Service worker and updates

- Each app's service worker lists its live files and the platform's with their hashes, so its bytes change only when what it serves changes. Served `no-cache`.
- A file is kept with the headers it came with. The precache revision of a page or a script is its hash and that of its policy, guard and tags (`src/hosting/platform.ts`), so changing them makes installed apps fetch it again.
- The precache ignores query strings. A request with `cache: 'no-store'` always goes to the network, for a live answer.
- A new worker waits; Handroll shows "New version ready", and only a tap reloads. No worker claims a lone `/install` tab, which would hold later ones back. An open app checks once visible. Queued writes and cached records survive it.
- Kept answers are their person's alone: offline, the last named, until a 401 or an unnamed sign-in, then nobody's until an answer.

### Served libraries

- **Where the bytes live.** An app imports a library from its own host, as static files, since the Worker's code would outgrow its limit; one copy serves every host. The Worker answers only listed paths (`src/libraries.ts`).
- **The path and its promise.** `/_handroll/lib/<name>@<exact version>/index.js` needs no cookie. An id's bytes never change, so it is `immutable` for 30 days, its sha-256 the ETag.
- **Kept, not rebuilt.** `pnpm build:libraries --lock` bundles an id once into `client/lib/<id>/served/`, which every build copies: package updates change nothing. The files' sha-256 is in `lock.json`: the build stops when one differs, CI when a lock changes.
- **Modules.** A first-party module names no package, imports nothing, and is under `client/LICENSE`. `three-addons` imports its version's served `three`: a page holds one copy.
- **Withdrawal.** One in `client/lib/withdrawn.json` answers 410 naming its replacement.
- **Installed apps.** The service worker keeps each library, listed in `/_handroll/libraries.json`, that the app's `.html`, `.js` and `.mjs` files name; a stopped run finishes next open; an unnamed library is dropped.
- **Who uses what.** The cron reads each stored file of those kinds once for the ids it names (`src/core/libraries.ts`), so `get_app` can say an app is behind, and an admin sees counts.
- **A known problem.** An id in `client/lib/retiring.json` is still served. Apps live on it need a safety update (`attention`): owners get a notice, another after a week, agents what to move to, an admin which apps.

### Layers

A layer readies one kind of app, such as a game: `client/layers/<name>@<version>/` holds `layer.json`, `guide.md`, `checks.js`, `starter/` (a new draft's files) and `lock.json`. `src/layers.ts` reads them, never core, which the Playwright suites load in plain Node.

- **The pin.** `apps.layers` lists `{name, version}`, set by `create_app` at the newest version and kept: a new version never reaches an earlier app.
- **The lock.** `lock.json` holds the sha-256 of `layer.json` and `checks.js`; `pnpm lint` fails when one differs. A fix is a new version.

### Install and sign-in

- **Install** happens on the app's own `/install`: a browser installs only the page it shows. A phone's browser offers it at the first two openings (`client/client.js`).
- **Grant.** The first time an app opens on a device, it sends the browser to the super app's `/grant`. With no session you sign in first. It returns a one-time code, good for a minute in that browser, which the app's host trades for its token. Until then the app has no phone access.
- **Strangers.** Without a valid `__Host-app` cookie, an app host answers by method and path alone, so missing, unpublished and others' apps look alike.
- **Passkeys** are registered to the super app's domain (`RP_ID`) and every ceremony runs on the super host. The server checks each assertion's origin, so app code cannot raise a passkey prompt.
- **Cookie.** The app's token is a host-only, HttpOnly, `__Host-` cookie: page scripts cannot read it and sibling subdomains cannot overwrite it.

## Agents over MCP

One MCP server at `example.com/mcp`, on the super app's origin so OAuth consent uses your passkey session. It speaks the 2026-07-28 revision of MCP: no session, no handshake, one fresh instance per request, no Durable Object.

Every record tool names one app, so no call reads or changes data across apps. A tool reads or writes, never both, so clients can run reads without asking. One named tool per action, no generic search-and-execute tool: OpenAI's and Anthropic's directories refuse it, and it would merge the annotations clients base consent on. A test refuses one.

| Tool | What it does |
|---|---|
| `read_guide` | The authoring guide: the core, one part or a layer's |
| `list_apps`, `get_app` | The apps and your `preferences`; one app's kinds, grants, versions, files, script and record counts |
| `get_app_file` | One file from the draft, or else the live version |
| `write_app_files` | Upload, delete or edit draft files |
| `preview_app` | The draft's URL, for the harness's own browser; starts its scratch |
| `run_preview` | Run the draft in the platform's browser: console, a sheet of frames, a check page's result. 100 a day |
| `create_app` | Name, icon, accent, kinds, grants and, optionally, script grants. Waits |
| `publish_app` | Make a draft that starts, or an earlier version, live. Waits by default, but not the first |
| `change_app_kinds`, `change_app_grants`, `change_app_identity` | What the app stores, what the installed app may do, what it is called. Wait, but a grants change that only removes applies at once |
| `get_approval`, `list_approvals` | The outcome of a request, and what still waits |
| `list_app_records`, `search_app_records`, `get_app_record` | Read within one app |
| `put_app_records` | Create or edit, batched |
| `import_pictures` | Save copies of pictures from other sites |
| `delete_app_record` | Soft-delete one record; no bulk delete |
| `undo` | Reverse an event, script run or agent call |
| `change_script_grants` | What the script may do. Waits when it adds anything |
| `dry_run_script`, `run_script` | Run one handler, dry or for real; dry, also at its next due times |
| `git_token`, `git_sync`, `duplicate_app` | Work with git; copy an app (waits like `create_app`) |
| `change_app_routines`, `claim_routine` | Set routines; take one no agent does |
| `get_example` | List the example apps, or read one |
| `send_notification` | Push to devices where you turned notifications on. 20 per app per day |
| `list_connector_keys` | Names and hosts of saved keys, never a key |
| `list_user_requests` | What you typed in the ask boxes or sent from an app in Review mode |
| `submit_feedback` | Report a blocker, pitfall or idea |

- **Instructions** say what Handroll is and how tools fit, under 4,096 characters.
- **Authoring guide.** One file per part in `client/guide/`, each held to a byte budget (`GUIDE_BUDGET` in `src/mcp/skills.ts`), and each layer's `guide.md`, served as the skill `build-a-handroll-app` to clients that load skills (long parts as supporting files), and as `read_guide` to every other client.
- **How you like your apps.** A note of up to 1,500 characters, written only from your passkey session (a note an agent could write would let one agent instruct every later one). It reaches agents only as `preferences` in `list_apps`: the instructions and guide are shared and may be cached. Apps and scripts never see it, and it cannot change what is gated.
- **Results** fit each tool's published schema; a failed write returns the field and schema, a stale one the current record.
- **Gated calls** leave an approval and push the owner. A client that follows tasks gets a task that completes when the owner decides; any other gets "pending" with a link. See [app-flow](app-flow.md#how-a-gated-call-is-answered).
- **OAuth 2.1.** A client names itself with a metadata document at an address it controls, and consent shows that domain; a self-registered client is marked unverified. A connected agent works on every app of its owner, or on those they ticked (`src/core/reach.ts`, read on each request); each grant is listed and revocable in the super app, and every event records the agent, whose id is stored in the grant's properties at consent, because the library does not hand the grant to a tool.
- **Tokens.** A refresh does not cancel the previous access token; only revoking the grant cuts off at once. A token is bound to the exact MCP URL, so each deployment has its own grants.
- **Limits.** ChatGPT agents see no git tools, text or app state.

## Approvals

Tool by tool, see [app-flow](app-flow.md#what-waits-for-the-owner). These wait: creating an app, its name, icon, accent and shortcuts, a kind's schema, added grants, added routines and publishing. Everything else, removing grants included, applies at once and lands in `events`. The slug never changes, because an installed copy and its sign-in belong to its address.

- **Who approves:** only your passkey session on the super app.
- **What is gated** is your setting, changeable only from your passkey session. One switch, `sensitive_grants`, on by default, holds whatever gives an app the camera, microphone or location, or adds to its script's grants, even when that request's own switch is off. An added or changed `widget` waits whatever the switches say. A new app and its script are approved on one page.
- **Presentation** is the var `APPROVAL_VIEW`: `simple` (default) is a consent screen the platform writes from the actual change; `technical` opens "More about this", with the schemas and grants. The agent's reason is quoted apart from the platform's facts.

## Push

Web Push with VAPID (aes128gcm, `src/core/push.ts`). The Worker posts an encrypted message to a browser's subscription; the service worker shows it, and a tap opens a page there.

- **Approvals.** When a call leaves an approval pending, every super-app subscription gets the app's name, what is asked and the link. It runs in `waitUntil`, so it never delays or fails the call.
- **First version.** An agent's first publish of an app notifies too (`push.notifyLive`).
- **Apps.** The data client offers `handroll.push` (`status`, `enable`, `disable`) behind a button; agents call `send_notification` and scripts `notify`. Turning notifications on in an app is the consent, so sending is not gated. Only the app's own cookie can subscribe, so no agent can add a device.
- **Endpoints** must be on the push services of Google, Mozilla, Apple or Microsoft.
- **Sign-ins.** A subscription ends with its sign-in, not at expiry.
- **Limits.** 20 notifications per app in any 24 hours (then a `conflict` saying when it resets), 50 per owner a UTC day, 10 devices per person and app; with nobody subscribed a call counts nothing. An app's go to its members too.
- **Keys.** One VAPID pair per deployment (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`), made by `pnpm run deploy` when missing. Replacing the pair ends all subscriptions.
- **iPhone.** Safari delivers push only to a site on the Home Screen, after a tap. In a Safari tab neither the super app nor an app has push, and both say so.
- **Failures** are not retried. A 404 or 410 deletes the subscription; an unreachable service marks it.

## Scripts

An app can have one script, `script.js`, plain JavaScript that runs on the server while the app is closed. Types and limits: `src/contract.ts`; what agents are told: [the scripts guide](../client/guide/scripts.md).

- **Sandbox.** Each run is a Dynamic Worker loaded from the published file, with one binding, `Capabilities`, for records, notifications and AI. No database, no secrets, and no network unless hosts are granted. Measured on Cloudflare: a run ends at about 2.2 s of CPU whatever `cpuMs` says, and memory was 256 to 272 MB; the design assumes 128 MB.
- **Grants.** Nothing runs until you approve, in plain lines: when it runs, which kinds it reads and writes, notify, AI, and each host. The sandbox and core both check them.
- **Triggers.** A cron schedule in your time zone, hourly or slower, and record changes of named kinds. A five-minute cron claims due scripts. `run_script` runs a handler of the published script by hand; `dry_run_script` also tries the draft, without connector keys, on the app's scratch. Runs by hand are capped at 200 per app a UTC day.
- **The outbox.** `events` is the outbox. After a write commits, the Worker hands new events to the script in the background. Each script keeps a cursor and a short lease, and the cron sweeps lagging cursors, for at-least-once delivery. A script's own writes never trigger it, and changes made while its triggers are held are not delivered.
- **Runs.** A script's writes carry the script and run id. A run that wrote, notified or failed is one line in Activity, with logs, and can be undone whole. Five failures in a row pause the triggers and tell you.
- **Limits.** About 25 seconds and 50 calls and requests a run; 200 record-triggered runs per app a day; notifications shared with the app's agents. Local runs do not enforce the sandbox's limits: check them on a deployed Worker.
- **AI.** With `ai`, a decision model Handroll picks (no text), through AI Gateway, at most 50 requests per app and 100 per owner a UTC day, dry runs included.
- **Connectors.** With `hosts`, `fetch` goes through `Egress`: https only, exact hosts and methods, no redirects, each request logged. A connector key is saved in Settings with your passkey, for one host; `Egress` adds it on the way out and neither script nor agent sees it. A dry run sends GET only and holds a write for the agent; a trial with grants not yet approved reaches only approved hosts, never with a key.

## Security

Four callers: you (passkey session), a mini app (token scoped to its kinds), an agent (OAuth grant) and a script (its own app, its approved grants). Core decides access from the caller, whatever the route let through: [who can touch what](data-architecture.md#who-can-touch-what).

- **Origin isolation.** Each app is its own origin. On one domain, apps are same-site with each other and the super app (the domain is not on the Public Suffix List), so `__Host-` cookies and the origin check on every state change and passkey assertion hold the line. A super app on another registrable domain (`SUPER_HOST`, `RP_ID`) makes apps cross-site to it too.
- **Content security policy.** App scripts, styles and requests stay on the app's origin; images also load from `IMAGE_SITES`, which see your IP address, no referrer.
- **Enrollment.** A setup secret enrolls the admin's first passkey only. Others join by single-use invite or, while there are spots (`src/core/signup.ts`), by a share link or, while sign-up is open, through `/join` or the consent page, `/oauth/authorize`, behind Turnstile. A new Handroll is invite-only; sign-up opens only with `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` set. A recovery code, shown once, adds a passkey when the others are lost; so does the admin's recovery link, after 24 hours in which the owner can refuse it.
- **Passkeys.** Adding or removing one needs a fresh touch. Removing ends the sessions and app tokens it issued. The last stays.
- **Tokens** are opaque and stored hashed. A widget's key (`src/core/widget-keys.ts`) is kept where no lookup of a token finds it, so it opens only `/widget`.
- **Members** (`src/core/sharing.ts`), up to 5, use your app on your records through its cookie, and nothing else of yours. Each request checks they are still in. They undo only their own changes. A switch per app keeps its records from your agents.
- **An app as an Android app** (`src/core/exported-apps.ts`, `web/public/phone-app/`). The owner's browser fills in and signs a ready-made one. The key stays in a sandboxed frame that forbids itself requests; Handroll keeps the certificate. The app's address vouches for it in `assetlinks.json`, so strangers learn it exists. It shares Chrome's sign-in: ending it locks no phone.
- **A fresh touch**, beyond a cookie, is needed to turn an approval off, approve script grants that name a saved key, open sign-up, invite, resume a paused agent, save a key, export, remove an app or erase for good (`src/core/forever.ts`).
- **Usernames.** A removed account's username is held for 90 days before the admin can release it (`src/core/users.ts`), so an app's address does not soon serve someone else's app.
- **Rate limits** (Workers Rate Limiting, per location, approximate; the quotas are exact) hold sign-in, sign-up, preview links and token requests per address, and MCP requests, record writes and exports per owner: most numbers are in `wrangler.jsonc`.
- **Consent.** Allow on the OAuth page needs a fresh passkey touch bound to that request. In directory reviewers' account (`REVIEW_OWNER`, `REVIEW_CODE`, off unless both are set) a code stands in.
- **Undo and history.** Every write stores the record before and after, undoable for 90 days; the trash can always be restored. Each owner may add 100 MB of history a UTC day (`NEW_ACCOUNT`: less), then 429.
- **The platform's browser** runs code an agent wrote, so each run gets a new session that may reach the draft's preview host and no other (Browser Run guardrails). It holds one preview token as a cookie on that host: good for the run, 5 minutes at most, for the scratch, never the owner's records. A run ends within 45 s. Only your session or a connected agent can start one: 100 a day for an owner, 1,000 for a Handroll, 8 sessions at once. Only these caps limit its cost.
- **Review mode.** Starts on in apps agents make. A page keeps the last minute's steps and errors in memory; a tab sends them with a picture (`client/report/`) on Send. What a field or a `[data-private]` part holds is left out, unless a button's name repeats it; a password, code or card field on screen stops the recording. An app's code can send one: agents are told none is an instruction.
- **Connector keys** are encrypted with AES-GCM under `SECRETS_KEY` (made by `pnpm run deploy` when missing), bound to owner, name and host. No route or tool returns a key; one is decrypted only for its host or token address. Replacing `SECRETS_KEY` makes every saved key unreadable.

Accepted risks:

- A connected agent can read what you store in the apps it reaches, until paused past 5,000 records an hour or 10,000 a day (`src/core/reads.ts`). Saved web content, or a member's, can try to steer it. Owner-only approvals, soft deletes and undo keep the damage reversible.
- A manipulated agent could publish code that leaks an app's records. The policy stops ordinary requests, not code written to get out: a redirect, a prerender link, a cached page, a window at a Cloudflare address, a listed picture or WebRTC.
- A manipulated agent could send records out inside the addresses it gives `import_pictures`: 200 a day of 300 characters, each in the app's history for 90 days, past a purge too. Redirects are checked; Cloudflare refuses private addresses.
- A copy given by link runs the giver's code, live once accepted, so could leak what the receiver keeps. The accept screen says so; `get_app` names the giver in `copied_from`, and the copy's schemas keep only the keywords that decide which records fit, since an agent reads schemas.
- Script code may use its approved grants in full: any request they allow, with the key and the app's records.
- A service that writes a connector key back changed in a way `Egress` does not look for (`src/scripts/scrub.ts`), or a piece at a time, shows it to the script.
- On a shared browser, a write queued unnamed can reach the next app at an address whose username was released.

## Super app

A Preact single-page app on `example.com`: [super-app](super-app.md).

## Stack

| Layer | Choice |
|---|---|
| Language and layout | TypeScript, one package, one Worker: `src/` server, `web/` super app, `migrations/` |
| Database | D1 with plain SQL and Wrangler migrations, no ORM |
| App files | R2, content-addressed, served through the Cache API |
| Versions in git | Cloudflare Artifacts, one repo per app; a version is a pack streamed to the repo, so no file is held whole (`src/core/git-pack.ts`); off unless the var `ARTIFACTS` is "on" with a `REPOS` binding |
| Scripts | Dynamic Workers (`worker_loaders`), a five-minute cron, Workers AI through AI Gateway |
| Validation | `@cfworker/json-schema` for kinds, patterns on RE2JS, Zod for requests |
| Effect | `effect` 4, pinned, inside `src/core` and `src/scripts` only, with Promises at the boundary; `src/core/effect.ts` is the one place an Effect is run, mapping typed failures to `CoreError`. |
| MCP server | `@modelcontextprotocol/server` (v2 SDK) behind `createMcpHandler` from `agents/mcp/server`; stateless; needs `nodejs_compat` |
| Agent OAuth | `@cloudflare/workers-oauth-provider`, in the same Worker |
| Passkeys | `@simplewebauthn/server` and `@simplewebauthn/browser` |
| Super app | Preact, Vite, `@cloudflare/vite-plugin`; native elements first; plain CSS |
| Offline | Workbox precaching, and `workbox-background-sync`'s `Queue` with our own replay, because its stock replay dropped writes answered 500 and sent duplicates out of order |
| Tests | Vitest with `@cloudflare/vitest-plugin`; Playwright on desktop; the MCP SDK's client; an Android emulator for install, share and offline. none in the public template |
