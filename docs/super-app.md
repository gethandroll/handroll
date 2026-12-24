# Handroll: the super app

The super app on `example.com`: screens, the ask box, updates, working offline, and the Android and iOS wrappers. The rest is in [architecture](architecture.md).

## Screens

Three tabs, Apps, Explore and Settings, in a floating tab bar. Light and dark follow the system; desktop keeps one column.

| Screen | Address | Shows |
|---|---|---|
| Apps | `/` | Above the grid, "Shared with you": apps people shared, each with Leave and, with `ABUSE_EMAIL` set, "Report this app", an email there. The grid of apps, a banner for pending approvals, and the ask box for a new app. A live app's tile opens the app; its footer, "Manage", opens its page, and reads "Needs attention" in amber while the app needs its owner (a script stopped after failing, a missing key, a lapsed connection, a script never given grants, a routine with no agent, pages that keep failing, a routine whose agent has not come for a day past a time it was due). Until an agent is connected, the "Connect an agent" card replaces the ask box; returning to the tab checks again. With no apps, the first run offers the examples in one tap, then the steps to connect an agent and ask. In a person’s first four weeks (`me.tips`), one tip’s card (`web/src/tips.tsx`, loaded only then) takes the week-one question's place; `app.tsx` counts `?tip=<tip>` addresses as taps. Before both, once, a dialog offers notifications (`web/src/notify-ask.tsx`) |
| App page | `/apps/<slug>` | Icon and name with Open and Install; the app's `about` sentence; "What it’s for", closed until opened, the app's brief, if any, and how to correct it through the agent; its address; one amber block with each reason it needs its owner and the fix ("Ask to fix this", Resume, "Add it in Settings", "Reconnect it in Settings", or for a routine the ask box's button, and Remove: it starts on the routine's agent, to set it up again; asking another takes it from that one, as a line says first); an ask box for changes to this app; for a live app, the Review mode switch; "What you sent from <app>", if any, each with its words, day, what it held and Delete, which asks first; rows to Inside, History, Use it together, Copies, Signed-in devices and "Tell the people who run Handroll"; and Remove, which asks first |
| Inside | `/apps/<slug>/inside` | What the app keeps and what the phone may do, with a link to deleted items; its script's last runs, Pause and Resume, "Ask to fix the last error" and every request it made lately; and each routine with its agent, its instructions and a button to ask that agent to run it now |
| History | `/apps/<slug>/history` | The last three changes with undo and a link to all of them; each version, newest first, with "Go back to this version", and "Clone with git" where git keeps them |
| Use it together | `/apps/<slug>/people` | A live app's people with Remove, open links with Cancel, "Make a link for one person" (shown once) and your agents' switch |
| Copies | `/apps/<slug>/copies` | "Make a copy" (with git on), and "Give a copy": a link that gives one person a copy, with the open links and Cancel |
| Signed-in devices | `/apps/<slug>/devices` | Devices signed in to the app, each with "Sign out" |
| Tell the people who run Handroll | `/apps/<slug>/report` | A note about this app to the people who run this Handroll |
| Deleted items | `/apps/<slug>/trash` | Restore, and "Delete forever", which asks first and cannot be undone |
| Approval | `/approvals/<id>` | The consent screen, without the tab bar. A new app's brief is shown above what it keeps; a publish or a change to it shows, under "What <app> is for will change", what differs, or once decided all. One that did not start says so; its button is "Publish anyway". Then "Approved" or "Not allowed", and the way on: Open, "Review next request", the app's page, or "Back to Apps" |
| Explore | `/explore`, `/explore/<idea>` | Ideas to start from, static files (`web/public/ideas.json` and `web/public/ideas/`), searchable and sorted onto four shelves (`web/src/ideas.ts`); the examples are entries too, which a signed-in owner can add as they are. An idea's page puts its first message in an ask box; a search that finds nothing offers its words in one. Works signed out, with "Sign in to make this app yours" |
| Settings | `/settings` | Connected agents, Disconnect, any pause, the "Connect an agent" card (`#connect` opens it), "Install on this device", notifications and tips, and rows to the screens below, "Sign out", and the privacy note and terms where this Handroll has them |
| Passkeys and sign-in | `/settings/passkeys` | Passkeys to name, rename or remove, and "Sign out everywhere" |
| Your data | `/settings/data` | "Export my data", one file, and "Delete my account", which takes the username and a passkey |
| Send feedback | `/settings/feedback` | A note to the people who run this Handroll, with the device and any app |
| How I like my apps | `/settings/preferences` | One note of up to 1,500 characters for every agent you connect, never shown to your apps |
| Everything that changed | `/settings/history`, `?app=<slug>` | Every change across apps, newest first by day, with undo, filtered by app and by kind of change. A script's run is one line with "Undo this run"; a routine's rewording shows both texts |
| For builders | `/settings/builders` | The MCP address with Copy, the approval rules, and notes from your agents to mark as triaged |
| Keys & connected services | `/settings/services` | Keys and connections apps use: add a key, connect a service (with the callback address to copy), reconnect, remove. Arriving from an approval that waits on a key or connection, it leads through each, filling in the form and moving focus on, then offers "Return to approve <app>"; `web/src/keys-step.ts` has the order |
| Sign-in | `/signin` | "Set up Handroll" with the setup code on a first run, else "Welcome back" with the passkey and the ways in without one. Signed out, every address but Explore shows it in place, then opens. At `/grant` it names the app; at `/copy/<code>` it says someone made a copy for you: "Make an account" while sign-up is open or full, else the waitlist |
| Not found | anything else | "Not found", with the way back to Explore or Apps |

Accounts add `/join/<code>` for an invite, `/join` while sign-up is open, `/recover`, `/copy/<code>` for a copy, and `/admin`, which counts live apps by library version and lists those on one with a known problem: their rules are in `src/core/users.ts`, `signup.ts` and `copies.ts`.

## Conventions

- **Look.** A vermilion bar with the mark, square 4px corners, ink on paper, vermilion for each screen's one main action and amber for errors.
- **Budget.** The script stays within 62 kB gzipped (`pnpm size`).
- **Typed API.** The super app calls `/s/*` (`src/super/api.ts`) through a small client (`web/src/route.ts`) that has the types of Hono's own, `hc`. The API is one chain of routes so Hono can infer its type; `tsc` emits its declarations into `.types/` for `tsc -p web`. Sign-in (`/auth/*`) and static files use the untyped `call`.
- **Headings and focus.** Each screen has one heading, which names the browser tab ("Recipes · Handroll", `Heading` in `web/src/ui.tsx`). Opening a screen moves focus to its heading, or to an address's `#`. A button is disabled while its work runs and gets focus back if it fails. Each way back names where it goes ("← Back to Recipes").
- **Approvals are for people who do not read code.** A consent or accept screen says in plain words what will be allowed and what could go wrong; the platform enforces what was approved, and no step depends on reading code or a diff.
- **Badge and shares.** The home screen icon shows the number of approvals waiting. Shares to Handroll (`GET /share`) fill the ask box on Apps, after sign-in if needed.

## The ask box

Six openers roll above the field ("There should be an app for…"), still for reduced motion and while the box has focus or text. Each ask is saved with `POST /s/requests`, then handed to your agent as "In Handroll, make me a new app: …" or "In Handroll, change my app Name (slug): …". Agents read requests back with `list_user_requests`.

- **The button** is "Ask Claude" or "Ask ChatGPT" for an agent connected from claude.ai or chatgpt.com, which opens its web app with the message (`claude.ai/new?q=`, `chatgpt.com/?q=`); otherwise "Copy prompt". That comes from where consent returned when it connected (`agents.opens`), never from its name.
- **Its menu** lists every connected agent, then "Copy to paste anywhere", and the share sheet when no agent has a link. The device remembers the choice.
- **Long asks.** One making the address longer than 4,000 characters opens the agent with a line naming the saved request instead.
- **Suggested words**, such as "Ask to fix this", go below what you typed and never replace it.

## Landing page and updates

`/` on the super host is the static landing page (`web/public/landing.html`) for a browser with no session cookie, and the super app otherwise. Sign-in is at `/signin` and links to Explore. Only the landing page gets `Cross-Origin-Opener-Policy: same-origin`, because an agent's OAuth popup passes through `/signin` and the policy would cut it off from the agent's window. Every file on the super host is served `nosniff`.

A deploy reaches an open super app at the next screen, without a prompt. Each time the tab comes back into view, and hourly, the page fetches `/signin` uncached and compares the hashed script and stylesheet names; once they differ, `go()` in `web/src/ui.tsx` loads the next screen fresh. Where a load would lose a place or a request it waits, and after 24 hours shows "Update ready, tap to reload".

## Service worker and offline

`/sw.js` is served `no-cache` with `default-src 'none'; connect-src 'self'` and registered on every load. It precaches the offline page (`/offline`, from `web/public/offline.html`). It serves `/assets/*` and `/brand/*` cache-first, navigations network-first with the offline page as fallback, and `GET /s/apps` and `GET /s/agents` network-first from a read cache, so Apps opens with the last list. Dropped on sign-out and any 401, so the next person never sees it. All else goes to the network, even approvals.

## Android app

The super app is also an Android app, a Trusted Web Activity. Three vars, empty by default, turn it on.

| Var | Does |
|---|---|
| `TWA_PACKAGE` and `TWA_SHA256_FINGERPRINTS` (comma-separated) | Together, `/.well-known/assetlinks.json` claims the super host for the app, so it opens Handroll's links and shares its passkeys; Android's dynamic rules keep `/grant`, `/shared/*`, `/oauth/*`, `/mcp`, `/auth/*` and `/.well-known/*` in the browser. `TWA_PACKAGE` alone lists the Play app in the manifest's `related_applications` |
| `TWA_PREFER_PLAY` = `"true"` | Browsers offer the Play app, not the web app |

The app cold-starts at `/signin?source=twa`, which the page remembers for the visit. Installing a mini app needs a full browser tab, not an in-app Custom Tab, so the app has one native activity, `OpenInBrowserActivity`, taking `handroll://open?url=<https address>`; an app page's Install link becomes an `intent://` URL to it, falling back to the install page.

## iOS app

`IOS_APP_IDS`, empty by default, lists the app IDs `/.well-known/apple-app-site-association` names for passkeys and universal links, and the paths left in the browser. Empty: a 404, no iOS app.
