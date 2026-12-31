# From an ask to an installed app

Dec 13, 2026

How an app gets made: create, preview, approve, publish, install, change. Tools are in `src/mcp/tools/`, what an agent is told in `src/mcp/instructions.ts` and `client/guide/`. Where things are kept is in [data-architecture](data-architecture.md); the MCP server itself is in [architecture](architecture.md#agents-over-mcp).

- **The owner** acts in a chat with their agent and in Handroll: the super app on `example.com`, and each app on `<slug>--<user>.example.com` (`example.com` stands for your Handroll's domain).
- **The agent** is Claude, ChatGPT, Gemini or another MCP client on the owner's subscription. It calls tools on `example.com/mcp` and opens previews in a browser of its own.
- **Handroll** is the one Worker. It calls no model to build.

```mermaid
sequenceDiagram
  autonumber
  actor U as Owner
  participant S as Super app (example.com)
  participant A as Agent (owner's own)
  participant M as Handroll MCP (example.com/mcp)
  participant P as App host (slug--user.example.com)

  Note over U,M: Connect, once per agent
  U->>A: Add the MCP server in the agent's settings
  A->>M: Connect as an OAuth client
  M->>U: Consent page, approved with a passkey
  M-->>A: OAuth grant, for every app or those ticked

  Note over U,M: Ask and create (gated)
  U->>S: Type the ask
  S->>A: Open the agent with the ask
  A->>U: Propose the app
  A->>M: create_app
  M-)U: Push: an approval waits
  U->>S: Approve
  M-->>A: applied (task result, or get_approval)

  Note over A,P: Build and preview (not gated)
  loop Until it works
    A->>M: write_app_files, preview_app
    A->>P: Open the preview in its own browser
  end

  Note over U,P: Publish (gated: see 6)
  A->>M: publish_app
  U->>S: Approve
  Note over U,P: Install and use
  U->>P: Open /install, confirm on the super app
  P-->>U: Installed-app cookie, then Install app
```

## 1. Connect an agent

The owner adds `https://example.com/mcp` in the agent's settings; [connect-your-agent](connect-your-agent.md) has the steps per client. The agent identifies itself as an OAuth 2.1 client (a Client ID Metadata Document or dynamic registration). The owner allows it with a fresh passkey touch; a signed-in session alone is not enough. The grant covers every app and is named, listed and revocable in Settings.

## 2. Ask

The owner types into an ask box: on Apps or Explore for a new app, on an app's page for a change. Handroll saves the words in `requests` and opens the agent with "In Handroll, make me a new app: …" or "In Handroll, change my app Name (slug): …" (or copies them, for an agent with no link). An ask too long for the link names the saved request.

The agent calls `list_apps`, reads the authoring guide (skill `build-a-handroll-app`, or `read_guide`), and `list_user_requests` if the ask was cut short. It then decides the app with the owner as the guide's "Deciding the app with the user" says: it builds at once when told to or when the ask is specific, and otherwise proposes, with choices, in at most two rounds. It settles first what `create_app` fixes: kinds, who writes the records, name, about line, icon, accent, shortcuts, routines and slug.

## 3. Create the app (gated)

| Who | Does |
|---|---|
| Agent | `create_app` with `slug`, `name`, `icon` (SVG), `accent`, `kinds`, `grants` (`{"records": {"<kind>": "read" or "write"}, "share_target"?: true}`; a kind left out is out of the pages' reach), a `reason`, and optionally `about`, `brief`, `layers`, `shortcuts`, `routines` and `script_grants` (what its script may do, approved on the same page) |
| Handroll | Validates the change, stores it in `approvals`, pushes the headline to the owner's phone, and answers at once (see "How a gated call is answered"). Nothing has changed yet |
| Owner | Opens `/approvals/<id>` in a passkey session. Handroll writes the screen from the change itself ("Claude wants to create an app called Recipes", then what it keeps); the agent's reason is shown apart, as a quote |
| Handroll | On approve, validates again and applies the change in one batch. The app exists, with no files and nothing live |

## 4. Build and preview (not gated)

Nothing here reaches an installed app.

- **Files.** `write_app_files` uploads browser-ready files (non-text as base64), or `edits` replaces one exact passage. With git on, `git_token`, a push to `main` and `git_sync` do the same. Each write updates the draft version, started from the live version when there is none.
- **Data.** `put_app_records` imports or seeds, up to 100 records a call.
- **Preview.** `preview_app` returns a link to `<slug>--<user>--preview.example.com`, a separate origin. The agent opens it in a browser it controls and does not send it to the owner. The first open trades the link for a cookie that lasts the hour, so the link is worthless afterwards. The preview acts as the agent on the app's scratch, its own copy of the records: what it adds, edits or deletes there changes nothing the owner keeps, and publishing deletes the scratch.
- **Iterate.** The agent checks the console (a CSP violation is an error), a phone-sized window and the dark scheme, fixes and reloads. A `preview_app` link has no service worker; `run_preview` with an `offline` step runs the platform's over the draft, to see the app open, queue a write and open a deep link with no signal.

## 5. A script, when the app needs one

The agent uploads `script.js`, tries it with `dry_run_script` (writes and sends nothing), then asks for its grants with `change_script_grants`, unless it gave them to `create_app`. Adding a script grant waits for the owner, unless they switched that off. They read it as plain sentences: when it runs, what it reads and writes, whether it may notify or use AI, each host it may contact. A connector key must be saved in Settings first. Triggers and `run_script` run only the published script; a draft runs only as a dry run, which sends no connector key. The order is in [the scripts guide](../client/guide/scripts.md), "Testing a script".

## 6. Publish

`publish_app` opens the draft and makes it live. One that does not start is refused, or waits for the owner on request; with no browser free it goes unopened. A first version goes live at once, as approving `create_app` covered it; later ones wait by default. Two always wait: a new `script.js` whose grants name a host, and any version while the owner keeps agents out. The request is pinned to the draft's exact files. The owner sees each change. An open app shows "New version ready". The app's brief comes with `create_app`, and with a `publish_app` that changes it.

`publish_app` with an earlier `version` is a rollback, through the same gate. An app has at most one draft and one live version; every version is kept.

## 7. Install and use

Only the owner can install, and no device reaches the app's records until they do.

1. The owner opens `<slug>--<user>.example.com/install`. With no cookie, the app sends the browser to the super app's `/grant`, which answers at once if the owner is signed in there, and otherwise asks them to sign in first.
2. Handroll returns the browser to the app's host with a one-time code, good only in that browser, and swaps it for an installed-app token: a host-only, HttpOnly `__Host-app` cookie for 400 days, limited to the app's `grants`.
3. The owner installs the page to the home screen. When Chrome's prompt is slow, dismissed or never offered, the page shows the steps. From Add to the installed icon, system taps included, it took 7 taps on Android (a Pixel emulator with an older Chrome) and 6 on an iPad in Safari, against a target of 3.

In use, every write is checked against its kind's schema and version and lands in `events`. Offline, the app opens from its cache and queues writes, sent in order once it is back. A change to a kind the script listens to is handed to `onRecord`; a schedule runs `scheduled`. The owner can undo one write, script run or agent call.

## 8. Change it later

The same loop, from the ask box on the app's page: `get_app`, `get_app_file` and `list_app_records`, then `write_app_files`, `preview_app` and `publish_app`. Publishing waits by default, as does any change that adds to the app; both can wait at once.

## 9. Routines: the agent's own part

Some apps depend on work the agent keeps doing: filling records from mail, a weekly review. The agent offers it in the proposal and declares each as a routine with `create_app` or `change_app_routines`: what it does, its cadence, the kinds it reads and writes, its instructions. Handroll stores it and which agent does it, and another agent can take one over with `claim_routine`. Handroll never runs a routine: the agent's own scheduler, or a sentence the owner sends, starts it. Its writes are ordinary agent writes.

## What waits for the owner

The owner hears of a waiting change three ways: the agent's link, a push, and the super app's banner and badge.

| Change | Tool | Waits? |
|---|---|---|
| Create or copy an app (a copy needs git on) | `create_app`, `duplicate_app` | Yes, unless the `create_app` gate is off |
| Name, icon or accent | `change_app_identity` | Under the `create_app` gate. The slug never changes |
| Add a kind or a field | `change_app_kinds` | Unless the `change_kinds` gate is off. Grants for a kind added in the same call are part of the one approval |
| Installed app's grants | `change_app_grants` | When adding, unless the `change_grants` gate is off. Camera, microphone and location also wait while `sensitive_grants` is on; a widget always. Removing applies at once |
| Script grants | `change_script_grants`, or `script_grants` on `create_app` | When adding, unless the `sensitive_grants` gate is off, and with it `change_grants` (or `create_app`, for a new app). Removing applies at once |
| Add a routine, or change what the owner reads of one | `change_app_routines` | Under the `create_app` gate. Rewording instructions or removing applies at once; `claim_routine` never waits |
| Publish or roll back | `publish_app` | By default, but not a first version. Always as section 6 says |
| Draft files, records, script runs, notifications | `write_app_files`, `git_sync`, `put_app_records`, `delete_app_record`, `undo`, `dry_run_script`, `run_script`, `send_notification` | No. Record writes are in `events` and can be undone; a run acts within approved grants; a notification reaches only devices that turned them on |

Each change that waits has a tool of its own, so a client can tell from the tool what it is asked to allow. The owner's own changes in the super app are never gated.

## How a gated call is answered

Core leaves an approval in D1 and pushes the owner's phone without the call waiting. `src/mcp/gated.ts` then answers by what the client declared:

| The client | Gets | Learns the outcome |
|---|---|---|
| Follows tasks (`io.modelcontextprotocol/tasks`) | A task, `working`, with the approval link in its status | `tasks/get`; when decided, the task is `completed` with the tool's result |
| Any other | `{"status": "pending", "approval": {id, url}, "message"}` | `get_approval`, which waits a while when the request is new |

- **The task is the approval.** Nothing else is stored. Cancelling a pending task withdraws the request.
- **The client is never asked a question**, by elicitation or inside a task: the owner may be on their phone.
- **Nothing wakes the second kind** after its reply, so the approved page gives the owner a message for it.
- **Only the owner's passkey session can approve**, and the change applies the moment they do.
- **A decided request** reads `applied` with the app as it is now, or `denied`. A denied request is not to be sent again unchanged.
