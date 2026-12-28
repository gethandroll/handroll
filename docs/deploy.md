# Deploying your own Handroll

Handroll runs as one Cloudflare Worker with D1, KV, R2, Workers AI and Dynamic Workers, on your own Cloudflare account and domain. The Deploy to Cloudflare button in the README sets it up. Here `example.com` stands for your domain.

## At a glance

| | Step | How |
|---|---|---|
| 1 | Have the Workers Paid plan | Dashboard, Workers & Pages, Plans |
| 2 | Have your domain on the same Cloudflare account | `cf zones list` shows the account's domains |
| 3 | Add the two DNS records | The commands under [The two DNS records](#the-two-dns-records) |
| 4 | Choose a setup secret and save it | `openssl rand -base64 32` |
| 5 | Press the button; give it the setup secret and the domain | [The README](../README.md) |
| 6 | Read the end of the build log | `DEPLOYED: https://example.com answers`, or `DEPLOY FAILED:` with the fix |
| 7 | Create your passkey | Open `https://example.com/signin`, enter the setup secret |
| 8 | Connect your agent | `https://example.com/mcp` |

The deploy checks the domain, the DNS records and the setup secret before it changes anything, and checks the live site afterwards. A failed check fails the build with a `DEPLOY FAILED:` block that gives the fix ([When the deploy fails](#when-the-deploy-fails)).

Commands starting `cf` are Cloudflare's command line: `npm install --global cf`, then `cf auth login`. Each has a dashboard way too.

## Before you press the button

1. **The Workers Paid plan** (5 US dollars a month). App scripts need Dynamic Workers, which the free plan lacks.
2. **A GitHub or GitLab account.** The button copies the repository there, and Cloudflare deploys from that copy on every push.
3. **A domain on the same Cloudflare account**, with nothing on it you want to keep. Handroll takes `example.com` and `*.example.com`: each app has its own subdomain (`recipes--ana.example.com`, its draft `recipes--ana--preview.example.com`). `workers.dev` cannot do this. Passkeys are tied to the domain, so moving later means enrolling again.
4. **The two DNS records** below.
5. **A setup secret**: any long random string. Save it. It creates your first passkey, and gets you back in if you lose every passkey.

If your account has never used R2, open R2 in the dashboard once and turn it on.

### The two DNS records

They point nowhere; they let Cloudflare hand requests to the Worker. The deploy cannot make them, because the build's token cannot edit DNS.

```sh
cf dns records create --zone example.com --body '{"type":"AAAA","name":"example.com","content":"100::","proxied":true}'
cf dns records create --zone example.com --body '{"type":"AAAA","name":"*.example.com","content":"100::","proxied":true}'
cf dns records list --zone example.com     # both are there, with "proxied": true
```

In the dashboard: your domain, DNS, two `AAAA` records with content `100::`, proxied (orange cloud), named `@` and `*`.

## What the button asks for

- **`SETUP_SECRET`**: the setup secret you saved.
- **`BASE_HOST`**: your domain.
- **The build and deploy commands**: leave them as filled in.

You may rename the repository, the Worker and the resources.

## After you deploy

1. **Read the end of the build log** (Workers & Pages, your Worker, Builds). `DEPLOYED: https://example.com answers` means it is live. On `DEPLOY FAILED:`, do what it says, then **Retry build** or push a commit. No Worker in sight? Switch accounts at the top left.
2. **Create your passkey.** On the sign-in page, enter the setup secret as the setup code and make a passkey. You are now the owner, and the setup secret opens nothing while a passkey exists.
3. **Connect your agent**, as [the README](../README.md#connect-your-agent) says.

Optional: **AI in app scripts** needs an AI Gateway named `handroll-scripts`, which the deploy does not make. Until it exists only a script's AI call fails. Create it in the dashboard (AI, AI Gateway), or with a token that may edit AI Gateway:

```sh
curl https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai-gateway/gateways \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H 'Content-Type: application/json' \
  -d '{"id":"handroll-scripts","cache_invalidate_on_update":false,"cache_ttl":0,"collect_logs":true,"rate_limiting_interval":0,"rate_limiting_limit":0}'
```

## When the deploy fails

The first five stop the deploy before anything on your account changes.

| The block says | Fix |
|---|---|
| no domain is set | Put your domain in `BASE_HOST` in `wrangler.jsonc`, commit and push |
| the D1 database id, or the KV namespace id, is still the placeholder | Only without the button: `pnpm exec wrangler d1 create handroll-db`, `pnpm exec wrangler kv namespace create OAUTH_KV`, and put the ids in `wrangler.jsonc` |
| the Worker has no SETUP_SECRET | Only without the button: `SETUP_SECRET='<your setup secret>' pnpm run deploy` |
| a name does not resolve: the DNS record is missing | The `cf dns records create` command it prints ([The two DNS records](#the-two-dns-records)) |
| the DNS record is not proxied | Turn the proxy on for that record (the orange cloud) |
| the database migrations did not apply | See Wrangler's message above. Alone: `pnpm exec wrangler d1 migrations apply DB --env="" --remote` |
| wrangler deploy failed | See Wrangler's message above. Most often: no Workers Paid plan, the domain on another account (`cf zones list`), or R2 never turned on |
| the Worker is deployed and the domain does not answer as a Handroll | The `smoke FAILED` line names the request. New DNS records: wait a minute, then `node scripts/smoke.mjs https://example.com`. Watch the Worker with `pnpm exec wrangler tail` |

## What the button does

1. Copies the repository into your account, as a new repository, not a fork.
2. Makes a D1 database (`DB`), a KV namespace (`OAUTH_KV`) and an R2 bucket (`FILES`), and writes their ids into your `wrangler.jsonc`. Workers AI, the script loader, the rate limits and the five-minute cron come with the deploy.
3. Asks for `SETUP_SECRET` and `BASE_HOST`.
4. Connects your copy to Workers Builds, which runs `build` and then `deploy` (`scripts/deploy.mjs`) on every push. `deploy` checks the domain, DNS and setup secret, applies `migrations/`, deploys with any secrets the Worker lacks, and runs `scripts/smoke.mjs`.

It does not make the DNS records, the AI Gateway, or versions in git (Cloudflare Artifacts, left off in this config).

## Configuration

- **`BASE_HOST`** in `wrangler.jsonc` is the only place the domain is written. The build (`vite.config.ts`) routes the Worker on `example.com/*` and `*.example.com/*` from it, and makes no routes while it says `example.com`; add `routes` to `wrangler.jsonc` to set your own. The super app's host, the passkey domain and the push contact come from it too (`src/host.ts`).
- **Every other var** has a default in `vite.config.ts` (`DEFAULT_VARS`). Add one to `vars` in `wrangler.jsonc` to change it.
- **`workers.dev` alone is not supported**: it has no wildcard subdomains, so no app could open.
- **A subdomain** (`apps.example.com`) works, but `*.apps.example.com` needs an Advanced Certificate.

### The secrets nobody chooses

`VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (notifications) and `SECRETS_KEY` (encrypts keys you save for outside services). The first deploy makes them; later deploys leave them. Nobody can read them back. A new Worker gets new ones: phones must turn notifications on again and saved keys must be saved again. Apps and records are unaffected.

To hold them yourself, run `node scripts/secrets.mjs`, save the output, and `pnpm exec wrangler secret put <NAME>` each one before any phone turns on notifications or you save a key.

Optional: `OPENAI_APPS_CHALLENGE`, the token OpenAI gives when you submit to ChatGPT's app directory. `pnpm exec wrangler secret put OPENAI_APPS_CHALLENGE`, no deploy needed; `/.well-known/openai-apps-challenge` then serves it.

## Moving to another domain

Add [the two DNS records](#the-two-dns-records) to the new domain, change `BASE_HOST`, push, then clear the old passkeys and enrol again with the setup secret. Apps and records stay.

```sh
pnpm exec wrangler d1 execute DB --remote --command "DELETE FROM sessions; DELETE FROM challenges; DELETE FROM passkeys;"
```

## Lost every passkey

Run the same command to clear the old passkeys. The sign-in page then asks for the setup code: enter the setup secret and make a new passkey. Apps and records stay.

## Without the button

```sh
pnpm install
pnpm exec wrangler login
pnpm exec wrangler d1 create handroll-db               # put the database_id it prints in wrangler.jsonc
pnpm exec wrangler kv namespace create OAUTH_KV        # put the id it prints in wrangler.jsonc
pnpm exec wrangler r2 bucket create handroll-app-files
```

Put your domain in `BASE_HOST` in `wrangler.jsonc`, add [the two DNS records](#the-two-dns-records), then:

```sh
pnpm build
SETUP_SECRET='<your setup secret>' pnpm run deploy
```

Later deploys are `pnpm build && pnpm run deploy`.

## Updating

Your copy does not follow the template. To take a new snapshot, in a clone of your copy:

```sh
git remote add template https://github.com/gethandroll/handroll.git   # once
git fetch template
git rm -rq . && git checkout template/main -- .    # every file as the new snapshot has it
git checkout HEAD -- wrangler.jsonc                 # but keep your own config: your ids and your domain
git diff template/main -- wrangler.jsonc            # see whether the snapshot's config gained anything yours lacks
git commit -m "Update Handroll" && git push
```

The push deploys it; new migrations apply before the new code goes live. If you changed the code yourself, merge instead: `git merge template/main --allow-unrelated-histories` the first time, `git merge template/main` after.

## Things you may want to change

- **The landing page** at `/` is `web/public/landing.html`.
- **The rate limits** use namespace ids `1001` to `1005` in `wrangler.jsonc`; they must not clash with other rate limits on your account.
- **The AI Gateway's name** is the var `AI_GATEWAY` (`handroll-scripts`). Its dashboard page has the logs, rate limits and spend limits for every script AI call.
- **`PASSKEY_SIGNAL`** (`off`): when `on`, a sign-in with a passkey this Handroll does not know tells the device to stop offering it. Only turn it on if no other deployment shares the passkey domain (`RP_ID`).
- **`TERMS_START`** (`open`): the day a change to the hosted Handroll's terms starts. Leave it out.

## Checking a new deploy

`e2e/deploy/check.mjs` walks through a deploy as you and your agent would, with a headless browser. Run it from a clone of your copy, after the domain is set and **before you create your own passkey**:

```sh
pnpm install
pnpm exec playwright install chromium        # once
SETUP_SECRET='<your setup secret>' node e2e/deploy/check.mjs https://example.com
```

It prints `PASS` or `FAIL` for:

- the smoke check: health, landing page, super app, MCP, OAuth metadata, a 404 on a subdomain with no app;
- enrolling the first passkey with the setup secret, and nothing with a wrong one;
- an agent connecting over MCP, creating an app with a page, an image and a script, and getting the image back from the preview (D1, KV, R2, the wildcard route);
- the script running once (the Dynamic Worker loader);
- the script asking the model (fails until the AI Gateway exists);
- with `--cron`, an hourly schedule run by Cloudflare's cron (up to 66 minutes).

To check that a push redeploys, change a word in `web/public/landing.html`, push, and watch the Builds tab.

### Afterwards

The check leaves an app, "Deploy check (test)", and a passkey only it holds (`.deploy-passkey.json`). Remove the passkey before creating yours:

```sh
pnpm exec wrangler d1 execute DB --remote --command "DELETE FROM sessions; DELETE FROM challenges; DELETE FROM passkeys;"
rm .deploy-passkey.json
```

Then enrol at `https://example.com/signin` with the setup secret, and remove the test app from its page.

## The smoke check alone

```sh
node scripts/smoke.mjs https://example.com
```

It needs no secret and changes nothing.
