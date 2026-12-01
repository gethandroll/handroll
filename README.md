# Handroll

**Roll your own apps, on demand.**<br>
Just ask your agent.<br>
Works with: Claude, ChatGPT, Gemini

Handroll is an open-source alternative to Claude's installable apps: your AI agent builds small personal web apps that install on your phone. Your agent writes each app over MCP, you approve it with a passkey, and the app's data lives as typed records in a database in your own Cloudflare account.

![Demo: an agent's create_app request, the approval page, signing in with a passkey and approving, then the new Bookmarks app opened on a phone and confirmed with the passkey](docs/media/demo.gif)

[Watch the 30-second video (MP4)](docs/media/demo.mp4). It was recorded from a local copy.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/gethandroll/handroll)

"Deploy your own" below says what the button needs and what to do after it.

## How it works

1. **Ask your agent.** Connect your agent to your Handroll's MCP server and say what you want ("an app to keep links from my phone"). The agent proposes the app, then calls `create_app` with its name, icon and the kinds of record it will store, each a JSON Schema.
2. **Approve with a passkey.** Creating an app waits for you. The agent hands you a link (and your phone gets a push if you turned notifications on). The approval page says in plain words what the app will keep and what your phone may do with it. Only your passkey session can approve.
3. **Open the app on your phone.** The agent uploads the app's HTML, CSS and JavaScript, previews the draft in its own browser and publishes it. The app gets its own subdomain. The first time you open it, you confirm with your passkey, and you can install it to your home screen.

What the platform does around the agent's files:

- **Records.** Every write is checked against the kind's schema, versioned and logged. Deletes are soft and every change can be undone.
- **Approvals.** Creating an app, renaming or restyling it, changing what it stores or what the phone may touch, adding to a script's grants, and (unless you turn it off) publishing a new version all wait for your yes.
- **Isolation.** Each app is its own origin with a strict content security policy and a token that reaches only its own kinds. A draft is served on a separate preview origin.
- **Offline.** Apps open with no signal, and writes made offline are queued and sent when the phone is back online.
- **Notifications.** An app can offer Web Push, and the agent can send through it (20 a day per app).
- **Scripts.** An app may have a server-side script that runs on a schedule or when records change, in a sandbox, with only the grants you approved: AI through Workers AI, and outside services through a proxy that adds keys you saved.
- **The super app.** At the root of your domain: your apps, pending approvals, connected agents, everything that changed with undo, and settings.

## What works today, and what does not

Works, and is tested end to end:

- One owner per deployment, signing in with passkeys.
- Android (Chrome) and desktop Chrome: install, offline use, the Android share target and notifications.
- Claude, ChatGPT and Gemini as the agent, each connected as a custom connector over MCP with OAuth. ChatGPT has built a full app with Handroll, used on Android, and Gemini has built an app from nothing that then installed on an iPad.

Not there yet:

- **iPhone.** Not supported. The install page shows the Add to Home Screen steps, but nothing has been tested on an iPhone, and Safari delivers push only to an app added to the Home Screen. On an iPad, an app installs from Safari with those steps; offline use and notifications have not been tested there.
- **More than one person.** A deployment has one owner. The first passkey needs a one-time setup secret, and further passkeys can only be added by that owner. There is no sign-up, and no sharing of apps or records.
- **Other agents.** The server speaks standard MCP over Streamable HTTP with OAuth, so other clients may work too; only Claude, ChatGPT and Gemini have been tested end to end.
- An agent you connect can read and change everything you keep. Approvals, soft deletes and undo limit what it can do without you.

## Deploy your own

Handroll runs as one Cloudflare Worker with D1, KV, R2, Workers AI and Dynamic Workers, on your own Cloudflare account and domain.

### Before you press the button

- **The Workers Paid plan** (5 US dollars a month). App scripts run in Dynamic Workers, which the free plan does not have, and the deploy fails without them.
- **A domain on the same Cloudflare account**, with nothing else on it that you want to keep. Every app lives on its own subdomain (`recipes.example.com`, and its draft on `recipes--preview.example.com`), so Handroll takes the whole domain: `example.com` and `*.example.com`. An address on `workers.dev` cannot do this.
- **A GitHub or GitLab account.** The button copies this repository into it. That copy is yours: Cloudflare builds and deploys from it on every push.

If your account has never used R2, open R2 in the Cloudflare dashboard once and turn it on first.

### What the button asks for

It makes a D1 database, a KV namespace and an R2 bucket for you, and asks for four secrets. Make them on your own computer and keep all four in your password manager:

| Secret | How to make it |
|---|---|
| `SETUP_SECRET` | `openssl rand -base64 32`. You type it once, to create your first passkey. Keep it: it is the way back in if you lose every passkey. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | The key pair for notifications. `curl -fsSL https://raw.githubusercontent.com/gethandroll/handroll/main/scripts/vapid.mjs \| node --input-type=module -` prints both ([the script](scripts/vapid.mjs) is 13 lines and only makes a key pair). Keep the pair, because a new one ends notifications on every phone. |
| `SECRETS_KEY` | `openssl rand -base64 32`. Keys you save for outside services are encrypted under it. Never change it. |

Leave the build command and the deploy command as the button fills them in: they run the `build` and `deploy` scripts in `package.json`, and `deploy` sets up the database tables before it deploys.

### After you deploy

The first deploy puts a Worker on your account that answers nothing yet: it does not know its domain. Four steps finish the job. In them, `example.com` stands for your domain.

1. **Add two DNS records** to the domain (Cloudflare dashboard, your domain, DNS). Both are type `AAAA`, content `100::`, proxied (orange cloud): one named `@` and one named `*`. They point nowhere; they only let Cloudflare hand the requests to the Worker.

2. **Tell Handroll its domain.** In your copy of the repository, edit `wrangler.jsonc`: remove the `//` in front of the four `routes` lines, and put your domain in place of `example.com` in the two routes and in the var `BASE_HOST`. That var is the only place the domain goes besides the routes. Commit and push. Cloudflare builds and deploys again in a few minutes.

   ```jsonc
   "routes": [
     { "pattern": "example.com/*", "zone_name": "example.com" },
     { "pattern": "*.example.com/*", "zone_name": "example.com" }
   ],
   ```

   Do this in the file and not in the dashboard: every deploy sets the routes and vars from the file again.

3. **Create your passkey.** Open `https://example.com/signin`, enter the setup secret where it asks for the setup code, and let your phone or computer make a passkey. That makes you the owner. From then on the setup secret opens nothing while a passkey exists.

4. **Connect your agent**, as the next section says.

Two things are optional:

- **AI in app scripts.** A script you allow to use a model reaches Workers AI through an AI Gateway. Create one named `handroll-scripts` in the dashboard (AI, then AI Gateway). The deploy does not make it, and until it exists a script's AI call fails. Everything else works without it.
- **Checking the deploy.** [`docs/deploy.md`](docs/deploy.md) has a script that goes through a new deploy end to end. The same page covers deploying from your own computer without the button, a subdomain in place of a whole domain, and moving to another domain.

Pick the domain with care. Passkeys are tied to it, so moving to another domain later means enrolling again.

### What it costs to run

The Workers Paid plan is 5 US dollars a month, and for one person Handroll stays inside what that includes: 10 million requests, the D1 database (5 GB), KV (1 GB), R2 (10 GB) and 1,000 Dynamic Workers a month. Each app with a script counts as one Dynamic Worker on each day its script runs. Workers AI is charged by use, only when a script you allowed asks a model, and Handroll stops each app at 50 requests a day. Cloudflare's [pricing page](https://developers.cloudflare.com/workers/platform/pricing/) has the current numbers.

### Updating

Your copy does not follow this repository by itself. This repository gets a new snapshot from time to time; to take one, in a clone of your copy:

```sh
git remote add template https://github.com/gethandroll/handroll.git   # once
git fetch template
git rm -rq . && git checkout template/main -- .    # every file as the new snapshot has it
git checkout HEAD -- wrangler.jsonc                 # but keep your own config: your ids and your domain
git diff template/main -- wrangler.jsonc            # see whether the snapshot's config gained anything yours lacks
git commit -m "Update Handroll" && git push
```

The push deploys it, and new database migrations are applied before the new code goes live. If you have changed the code yourself, merge instead: `git merge template/main --allow-unrelated-histories` the first time, and plain `git merge template/main` after that.

## Connect your agent

Your Handroll's MCP server is at `https://<your domain>/mcp` (Streamable HTTP, OAuth). The super app's "Connect an agent" card has an **Add Handroll to Claude** button, which opens Claude's **Add custom connector** box with that address filled in. Add it there, then approve the connection in your browser with your passkey and name the agent. To add it by hand, the same box is in Claude under **Customize → Connectors**.

Gemini and ChatGPT take the same address as a custom connector, added on their websites rather than in their phone apps: in Gemini under **Settings → Connected Apps → Custom apps** (a personal Google account is needed), in ChatGPT at `chatgpt.com/plugins` under **+ → Add custom MCP server**. Choose OAuth, then approve the connection with your passkey as above. Once added on the web, Gemini's phone app can use it too.

Then ask for an app. The card also has a starter message to paste, if your agent needs an introduction to Handroll.

## Develop locally

You need Node 22 and pnpm (the version is pinned in `package.json`).

```sh
pnpm install
cp .dev.vars.example .dev.vars     # then fill in the four values, as the file says
pnpm migrate:local
pnpm dev
```

The super app is then at `http://handroll.localhost:8787`. Enrol your first passkey there with the setup secret. An app is served at `<slug>.handroll.localhost:8787` and its draft at `<slug>--preview.handroll.localhost:8787`, and an agent on the same machine connects to `http://handroll.localhost:8787/mcp`. `PORT` moves every local command, so several checkouts can run side by side. `.dev.vars` is gitignored.

| Command | Does |
|---|---|
| `pnpm dev` | Worker and super app on one Vite server on `PORT` |
| `pnpm typecheck` | Make the `Env` type from `wrangler.jsonc`, then type-check the Worker and `web/` |
| `pnpm build` | Production build into `web/dist/` |
| `node scripts/smoke.mjs <origin>` | Probe a running Handroll: health check, landing page, super app, MCP, OAuth metadata, a subdomain with no app |

[`client/guide.md`](client/guide.md) is the guide your agent reads before it writes an app.

## What this repository is

This is the full source of Handroll as it is deployed, comments and all, under the AGPL (version 3 only). It is developed in a private repository and arrives here as snapshots, one commit each, so there is no pull request to send: open an issue, and a change lands with a later snapshot. [CHANGELOG.md](CHANGELOG.md) says what each one brought.

The test suite is not included. It runs on this same code before each snapshot is published, and the snapshot itself is type-checked and built; here you have `pnpm typecheck`, `pnpm build` and the deploy check in [`docs/deploy.md`](docs/deploy.md).

## License

Handroll is free software under the GNU Affero General Public License, version 3 only ([`LICENSE`](LICENSE)). You may run it and change it. If you change it and let other people use your copy over the network, the license asks you to offer those people the source of your version; the "Source code" link on the landing page is there for that, so point it at your own repository. The data client and platform files in `client/` and the example apps in `examples/` are under the MIT License (`client/LICENSE`, `examples/LICENSE`), so apps built on them can use any license.

## Problems

Open an issue at [github.com/gethandroll/handroll/issues](https://github.com/gethandroll/handroll/issues). For a security problem, please do not open a public issue: use "Report a vulnerability" on the repository's Security tab.
