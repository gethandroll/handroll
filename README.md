# Handroll

**Your apps, made to order.**<br>
Ask for an app or a game from the agent you already pay for. Handroll puts it on your phone, and your apps and data stay yours.<br>
Works with: Claude, ChatGPT, Gemini

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gethandroll/handroll)

Your agent writes each app over MCP, you approve it with a passkey, and it installs to your home screen. Its data lives as typed records in a database in your own Cloudflare account. [`docs/deploy.md`](docs/deploy.md) has what to have ready and every step.

To use Handroll without deploying it, [handroll.app](https://handroll.app/?ref=github) runs it for you.

<p align="center"><img src="docs/media/demo-play.gif" width="240" alt="Husky Hop on a phone: a husky bounces up snowy ledges while the score climbs."></p>

Husky Hop took one sentence to Claude and one approval. **12 minutes** after the ask, it was on the home screen:

| 1. Ask | 2. Approve | 3. Claude builds it | 4. It is on your phone |
|:-:|:-:|:-:|:-:|
| <img src="docs/media/demo-1-ask.png" width="200" alt="A chat with Claude asking for a game like Doodle Jump starring my husky. Claude names it Husky Hop and waits for approval."> | <img src="docs/media/demo-2-approve.png" width="200" alt="Handroll's approval page: Claude wants to create Husky Hop, which keeps runs: height, score, treats. Approve or Don't allow."> | <img src="docs/media/demo-3-build.png" width="200" alt="Claude's work summary: it runs a bot through the game and checks every ledge is within reach."> | <img src="docs/media/demo-4-home.png" width="200" alt="An Android home screen with the Husky Hop icon beside other Handroll apps."> |

Then one more sentence, and the game changed:

| 5. Ask for a change | 6. It changes |
|:-:|:-:|
| <img src="docs/media/demo-5-change.png" width="200" alt="The same chat. The person replies: His name is Ford. Also add a jetpack and make it a starry night."> | <img src="docs/media/demo-6-changed.gif" width="200" alt="Husky Hop after the change: a night sky, a jetpack, and the run ends on Good boy, Ford!"> |

Four of the other apps on that phone, all made with Handroll:

| Nines | Morsel | Healthy Bitz | Corpus |
|:-:|:-:|:-:|:-:|
| <img src="docs/media/app-nines.png" width="200" alt="Nines: a sudoku in play with a timer, pencil marks and hints."> | <img src="docs/media/app-morsel.png" width="200" alt="Morsel's Pantry tab: a shopping list from planned recipes, grouped by aisle."> | <img src="docs/media/app-healthy-bitz.png" width="200" alt="Healthy Bitz's Awards tab: a level bar and pixel-art awards earned from daily habits."> | <img src="docs/media/app-corpus.png" width="200" alt="Corpus: a reading desk of articles with topic filters, summaries and tags."> |
| A sudoku game | Recipes, a week's plan and the shopping list they add up to | Daily habits as quests, with awards to collect | A reading desk for articles worth keeping |

## How it works

1. **Ask your agent.** It proposes the app, then calls `create_app` with a name, an icon and the kinds of record it will store, each a JSON Schema.
2. **Approve with a passkey.** The agent hands you a link, and your phone gets a push if notifications are on. The page says in plain words what the app will keep and what your phone may do with it.
3. **Open the app on your phone.** The agent uploads the app's files, previews the draft and publishes it to its own subdomain. You confirm with your passkey the first time and can install it to your home screen.

What the platform adds:

| | |
|---|---|
| Records | Checked against the kind's schema, versioned and logged. Deletes are soft, and every change can be undone for 90 days. |
| Approvals | Creating an app, renaming or restyling it, changing what it stores or what the phone may touch, adding to a script's grants, and (unless you turn it off) publishing a new version of a live app all wait for your yes. |
| Isolation | Each app is its own origin, with a strict content security policy and a token that reaches only its own kinds. A draft is served on a separate preview origin. |
| Offline and push | Apps open with no signal and queue offline writes. Web Push, which the agent can also send through (20 a day per app). |
| Scripts | An optional server-side script per app, run on a schedule or when records change, in a sandbox with only the grants you approved: AI that sorts and decides, through Workers AI, and outside services through a proxy that adds keys you saved. |
| The super app | At the root of your domain: your apps, pending approvals, connected agents, every change with undo, and settings. |

## What works today, and what does not

Works, and is tested end to end:

- Accounts, each with a username and passkeys. The first account is the admin and invites others with single-use links, or opens sign-up to a set number of people. Nobody sees another account's apps or records, except in an app its owner shares with them.
- Android (Chrome), iPhone and desktop browsers: home-screen install, offline use and notifications, and the share target on Android.
- Claude, ChatGPT and Gemini, each connected as a custom connector over MCP with OAuth.
- An agent you connect can read and change everything you keep, or only the apps you choose. Approvals, soft deletes and undo limit what it can do without you.

Not there yet:

- **Sharing.** Up to 5 people you invite can use one of your apps with you, and each sees all its records. No records are private to one person, and changes show within about 15 seconds, not live.
- **Other agents.** The server speaks standard MCP over Streamable HTTP with OAuth, so other clients may work too.
- **Install UX.** Installing progressive web apps on iOS or from Android's in-app browser is still awkward.
- **More device access.** The camera, microphone and location work, with your approval, while an app is open. Apple Health and background location do not.
- **Database isolation.** All accounts share one D1 database, each row told apart by its owner.

## Deploy your own

Handroll runs as one Cloudflare Worker with D1, KV, R2, Workers AI and Dynamic Workers, on your own Cloudflare account and domain. You need the Workers Paid plan ($5/month), a domain on the same account with nothing else on it you want to keep, and two DNS records added before you press the button. [`docs/deploy.md`](docs/deploy.md) has every step.

For one person, Handroll stays inside what the Workers Paid plan includes. Each app with a script counts as one Dynamic Worker on each day its script runs. Workers AI is charged by use, only when a script you allowed calls a model, and Handroll sets conservative limits by default.

## Connect your agent

<img src="docs/media/settings-agents.png" width="240" align="right" alt="Handroll's Settings on a phone: connected agents ChatGPT, Gemini, Codex and Claude, each with a button to disconnect it.">

Your Handroll's MCP server is at `https://<your domain>/mcp` (Streamable HTTP, OAuth). Add it to your agent as a custom connector and approve the connection with your passkey. The super app's "Connect an agent" card has a tile for each agent but Gemini CLI, with its steps. [`docs/connect-your-agent.md`](docs/connect-your-agent.md) has the steps for every client.

## Develop locally

You need Node 22 and pnpm (the version is pinned in `package.json`).

```sh
pnpm install
node scripts/secrets.mjs > .dev.vars     # the four secrets, freshly made
pnpm migrate:local
pnpm dev
```

The super app is then at `http://handroll.localhost:8787`; enrol your first passkey there with the setup secret. An app is served at `<slug>--<username>.apps.localhost:8787`, its draft at `<slug>--<username>--preview.apps.localhost:8787`, and a local agent connects to `http://handroll.localhost:8787/mcp`. `PORT` moves every local command, so several checkouts can run side by side. [`client/guide/`](client/guide/) is what your agent reads before it writes an app.

| Command | Does |
|---|---|
| `pnpm dev` | Worker and super app on one Vite server on `PORT` |
| `pnpm typecheck` | Make the `Env` type from `wrangler.jsonc`, then type-check the Worker and `web/` |
| `pnpm build` | Production build into `web/dist/` |
| `node scripts/smoke.mjs <origin>` | Probe a running Handroll: health, landing page, super app, MCP, OAuth metadata, a subdomain with no app |

## What this repository is

The full source of Handroll as deployed, comments and all. It is developed in a private repository and arrives here as snapshots, one commit each, so pull requests cannot be merged: open an issue, and a change lands with a later snapshot. [CHANGELOG.md](CHANGELOG.md) says what each brought, and [`CONTRIBUTING.md`](CONTRIBUTING.md) says what makes an issue easy to act on. The test suite runs on this code before each snapshot and is not included.

## License

The platform is under the GNU Affero General Public License, version 3 only ([`LICENSE`](LICENSE)). If you change it and let others use your copy over the network, offer them your source: point the landing page's "Source code" link at your own repository. The data client and platform files in `client/` and the example apps in `examples/` are under the MIT License (`client/LICENSE`, `examples/LICENSE`), so apps built on them can use any license.

## Problems

Open an [issue](https://github.com/gethandroll/handroll/issues). For a security problem, do not open a public issue: use "Report a vulnerability" on the Security tab, as [`SECURITY.md`](SECURITY.md) describes.
