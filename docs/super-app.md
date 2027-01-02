# Handroll: the super app

The super app on `example.com`: screens, the ask box, updates, working offline, and the wrappers. The rest: [architecture](architecture.md).

## Screens

Three tabs, Apps, Explore and Settings, in a floating bar, or in the header from 720 pixels (45em). From 960 (60em), Apps and an app's page have two columns; others are centred. Light and dark follow the system.

| Screen | Address | Shows |
|---|---|---|
| Apps | `/` | Above the grid, "Shared with you": apps people shared, each with Install, Leave, "Add widget" as on the app page and, with `ABUSE_EMAIL`, "Report this app", an email there. The grid of apps, banners for approvals, recovery links and terms changes, and the ask box for a new app. A live app's tile opens the app, and shows its `about` on hover, focus or hold; its footer, "Manage", opens its page; it reads "Needs attention" in amber while the app needs its owner (a script stopped after failing or never given grants, a missing key, a lapsed connection, pages that keep failing, a routine with no agent or with one a day late). Until an agent connects, the connect card, headed "Make your own app", replaces the ask box; returning to the tab checks again. With no apps, the first run offers that card, then the examples in one tap (first, five, in the iOS app, which links to the browser). In a person’s first four weeks (`me.tips`), one tip’s card (`web/src/tips.tsx`) takes the week-one question's place, and with neither, `PLAY_LINK` is offered once on Android; `app.tsx` counts `?tip=<tip>` addresses as taps. Before both, once, a dialog offers notifications (`web/src/notify-ask.tsx`) |
| App page | `/apps/<slug>` | Icon and name with Open, Install and, in the Android app, "Add widget" for a live app that has one; its `about` sentence; which agent last worked on it, and when; "What it’s for", closed until opened, its brief and how to correct it through the agent; its address; one amber block with each reason it needs its owner and the fix ("Ask to fix this", Resume, "Add it in Settings", "Reconnect it in Settings", or for a routine the ask box's button, and Remove: it starts on the routine's agent, to set it up again; asking another takes it from that one, as a line says first); an ask box for changes; for a live app, the Review mode switch; "What you sent from <app>", if any, each with its words, day, what it held and Delete, which asks first; rows to Inside, History, Use it together, Copies, Signed-in devices and "Tell the people who run Handroll"; and Remove, which asks first |
| Inside | `/apps/<slug>/inside` | What the app keeps and what the phone may do, with a link to deleted items; its script's last runs, Pause and Resume, "Ask to fix the last error" and every request it made lately; and each routine with its agent, its instructions and a button to ask that agent to run it now |
| History | `/apps/<slug>/history` | The last three changes with undo and a link to all of them; each version, newest first, with "Go back to this version", and "Clone with git" where git keeps them |
| Use it together | `/apps/<slug>/people` | A live app's people with Remove, open links with Cancel, "Make a link for one person" (shown once) and your agents' switch |
| Copies | `/apps/<slug>/copies` | "Make a copy" (with git on), and "Give a copy": a link that gives one person a copy, with the open links and Cancel |
| Signed-in devices | `/apps/<slug>/devices` | Devices signed in to the app, each with "Sign out", and your home screen widgets of it, each with "Turn off" |
| Tell the people who run Handroll | `/apps/<slug>/report` | A note about this app to them |
| Deleted items | `/apps/<slug>/trash` | Restore, and "Delete forever", which takes a passkey |
| Approval | `/approvals/<id>` | The consent screen, without the tab bar. In sight, line by line: all an app may do, what changes, warnings and, above the pinned buttons, what a yes does. "More about this" folds the brief, fields and grants. One that did not start says so; its button is "Publish anyway". Then "Approved" or "Not allowed", and the way on: Open, "Review next request", the app's page, or "Back to Apps" |
| Explore | `/explore`, `/explore/<idea>` | Ideas to start from (`web/public/ideas.json`, `web/public/ideas/`), by shelf, search or tag (`web/public/tags.json`); a signed-in owner can add most examples. An idea's first message, or a search that finds nothing, fills an ask box. Hosted, it links the blog. Signed out, it offers "Sign in to make this app yours" |
| Settings | `/settings` | Connected agents, what each reaches (Change opens the Worker's `/reach/<id>`), Disconnect, any pause, the "Connect an agent" card (`#connect` opens it), "Install on this device" (a phone gets the store link in `PLAY_LINK` or `TESTFLIGHT_LINK` instead), notifications, tips, rows to the screens below, "Sign out", and any privacy note and terms |
| Passkeys and sign-in | `/settings/passkeys` | Passkeys to rename or remove, and "Sign out everywhere", apps and agents too if ticked |
| Your data | `/settings/data` | "Export my data" and "Delete my account", which take a passkey, and removed apps |
| Send feedback | `/settings/feedback` | A note to the people who run this Handroll, with the device and any app |
| How I like my apps | `/settings/preferences` | One note for every agent |
| Everything that changed | `/settings/history`, `?app=<slug>` | Every change across apps, newest first by day, with undo, filtered by app and kind of change. A script's run or agent's call is one line, undone whole; a routine's rewording shows both texts |
| For builders | `/settings/builders` | The MCP address with Copy, the approval rules, and notes from your agents to mark as triaged |
| Keys & connected services | `/settings/services` | Keys and connections apps use: add a key, connect a service (with the callback address to copy), reconnect, remove. Arriving from an approval that waits on a key or connection, it leads through each, filling in the form and moving focus on, then offers "Return to approve <app>"; `web/src/keys-step.ts` has the order |
| Sign-in | `/signin` | "Set up Handroll" with the setup code on a first run, else "Welcome back" with the passkey and the ways in without one. While sign-up is open and nobody was seen signed in here, "Create an account" leads. `/signin?made`, from the iOS app's sheet, asks for the passkey at once, then opens `to`. Signed out, every address but Explore shows it, then opens. `/grant` names the app; `/copy/<code>` the copy |
| Not found | anything else | "Not found", with the way back to Explore or Apps |

Accounts add `/join/<code>` for an invite, `/join` while sign-up is open, `/recover`, `/copy/<code>` for a copy, and `/admin`: rules in `src/core/users.ts`, `signup.ts` and `copies.ts`. The overview (`src/core/glance.ts`, whose words spare the script) leads to `/admin/signup` and five searchable lists, `?show=<filter>`.

## Conventions

- **Look.** A vermilion bar, square 4px corners, ink on paper, vermilion for each screen's one main action, amber for errors.
- **Budget.** The script stays within 67 kB gzipped (`pnpm size`).
- **Typed API.** The super app calls `/s/*` (`src/super/api.ts`) through a small client (`web/src/route.ts`) that has the types of Hono's own, `hc`. The API is one chain of routes so Hono can infer its type; `tsc` emits its declarations into `.types/` for `tsc -p web`. Sign-in (`/auth/*`) and static files use the untyped `call`.
- **Headings and focus.** Each screen has one heading, which names the browser tab (`Heading` in `web/src/ui.tsx`). Opening a screen moves focus to its heading, or to an address's `#`. A button is disabled while its work runs and gets focus back if it fails. Each way back names where it goes ("← Back to Recipes").
- **Approvals are for people who do not read code.** A consent or accept screen says in plain words what will be allowed and what could go wrong; the platform enforces what was approved.
- **Badge and shares.** The home screen icon shows the number of approvals waiting. Shares to Handroll (`GET /share`) fill the ask box on Apps, after sign-in if needed.

## The ask box

Six openers roll above the field, still for reduced motion and while the box has focus or text. Each ask is saved with `POST /s/requests`, then handed to your agent as "In Handroll, make me a new app: …" or "In Handroll, change my app Name (slug): …". Agents read requests back with `list_user_requests`.

- **The button** is "Ask Claude" or "Ask ChatGPT" for an agent connected from claude.ai or chatgpt.com, which opens its web app with the message (`claude.ai/new?q=`, `chatgpt.com/?q=`); otherwise "Copy prompt", which a wide window shows too. That comes from where consent returned (`agents.opens`), never from its name. Command or Control with Enter presses it.
- **Its menu** lists every connected agent, then "Copy to paste anywhere", and the share sheet when no agent has a link. The device remembers the choice.
- **Long asks.** One making the address longer than 4,000 characters opens the agent with a line naming the saved request instead.
- **Suggested words**, such as "Ask to fix this", go below what you typed and never replace it.

## Landing page and updates

`/` on the super host is the landing page (`web/public/landing.html`) for a browser with no session cookie, and the super app otherwise. Only the landing page gets `Cross-Origin-Opener-Policy: same-origin`, because an agent's OAuth popup passes through `/signin` and the policy would cut it off from the agent's window. Every file on the super host is served `nosniff`.

A deploy reaches an open super app at the next screen. When shown again, and hourly, the page fetches `/signin` uncached and compares the hashed file names; if they differ, `go()` (`web/src/ui.tsx`) loads the next screen fresh. Where a load would lose a place or a request it waits, and after 24 hours shows "Update ready, tap to reload".

## Service worker and offline

`/sw.js` is `no-cache` with `default-src 'none'; connect-src 'self'; img-src 'self'`, registered on every load. A cache the build names by hash holds `/offline`, `/assets/*` and `/brand/*`: a changed file brings a new worker and cache. `GET /s/apps` and `/s/agents` are network-first, saved until a sign-in, sign-out, 401 or the landing page. Pages are never saved: offline, all get `/offline`, listing the saved apps.

## Android app

A Trusted Web Activity. Three vars, empty by default, enable it.

| Var | Does |
|---|---|
| `TWA_PACKAGE` and `TWA_SHA256_FINGERPRINTS` (comma-separated) | Together, `/.well-known/assetlinks.json` claims the super host for the app, so it opens Handroll's links and shares its passkeys; Android's dynamic rules keep `/grant`, `/shared/*`, `/oauth/*`, `/mcp`, `/auth/*` and `/.well-known/*` in the browser. `TWA_PACKAGE` alone lists the Play and web app in the manifest's `related_applications` |
| `TWA_PREFER_PLAY` = `"true"` | Browsers offer the Play app instead |

The app cold-starts at `/signin?source=twa`, which the page remembers for the visit. Installing a mini app needs a full browser tab, not an in-app Custom Tab, so the app has a native activity, `OpenInBrowserActivity`, taking `handroll://open?url=<https address>`; an app page's Install link becomes an `intent://` URL to it, falling back to the install page. `AddWidgetActivity`, taking `handroll://widget?code=<code>`, asks Android to place a widget.

## iOS app

There, Install reads "Add to Home Screen". `IOS_APP_IDS` lists the app IDs `/.well-known/apple-app-site-association` names for passkeys and universal links, and the paths left in the browser. Empty: a 404.
