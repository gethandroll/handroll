# Deploying your own Handroll, and checking it

The README has the steps. This page says what each one does, what works before the domain is set, and how to check a new deploy from end to end.

## What the Deploy to Cloudflare button does

1. It copies the repository into your GitHub or GitLab account. The copy is a new repository, not a fork.
2. It reads `wrangler.jsonc` and makes what the Worker needs on your account: a D1 database (`DB`), a KV namespace (`OAUTH_KV`) and an R2 bucket (`FILES`). It writes their ids into `wrangler.jsonc` in your copy, in place of the placeholder zeros. Workers AI (`AI`), the script loader (`LOADER`), the two rate limits and the five-minute cron trigger need nothing made: they come with the deploy.
3. It asks for the four secrets listed in `.dev.vars.example`, with the descriptions from `package.json`.
4. It connects your copy to Workers Builds, which runs the `build` script and then the `deploy` script of `package.json`, now and on every later push. `deploy` applies the database migrations in `migrations/` and then deploys the Worker.

The button does not ask for a domain and cannot set routes. That is why the README's "After you deploy" has you edit `wrangler.jsonc` once.

## What it does not make

- **Routes and DNS records.** You add the two DNS records and the two routes. The domain itself goes in one var, `BASE_HOST`: the super app's host, the passkey domain and the contact that push services see all come from it (`src/host.ts`), so `SUPER_HOST`, `RP_ID` and `VAPID_SUBJECT` stay empty.
- **The AI Gateway.** Create `handroll-scripts` by hand if you want AI in app scripts.
- **Versions in git.** Handroll can also keep app versions as git commits in Cloudflare Artifacts. This config leaves that off and has no Artifacts binding.

## Before the domain is set

The first deploy answers on `<worker>.<your-subdomain>.workers.dev`, and every page there is a 404: Handroll answers only on the domain in `BASE_HOST`, which still says `example.com`. Nothing is broken. Set the domain and it comes to life.

Running on the `workers.dev` address alone is not supported. The super app and the MCP server would work there if you put that host in the vars, but no app could ever open, because `workers.dev` has no wildcard subdomains, and passkeys made there would not work on the real domain later.

A subdomain (`apps.example.com`, with apps on `*.apps.example.com`) works the same way with one more cost: Cloudflare's free certificate covers `*.example.com` but not `*.apps.example.com`, so you would need an Advanced Certificate for it. A whole domain is simpler.

## Moving to another domain

Passkeys are tied to the domain, so one made on the old domain does not work on the new one. Change the routes and `BASE_HOST`, push, then remove the old passkeys and enrol again with the setup secret. You keep your apps and records.

```sh
pnpm exec wrangler d1 execute DB --remote --command "DELETE FROM sessions; DELETE FROM challenges; DELETE FROM passkeys;"
```

## Lost every passkey

The sign-in page cannot let you in, and the setup secret works only while no passkey exists. Run the same command as above to clear the old passkeys. The sign-in page then asks for the setup code: enter the setup secret and make a new passkey. You keep your apps and records.

## Without the button, from your own computer

The button is the tried way. By hand, you make the three resources yourself, since nothing replaces the placeholder ids for you:

```sh
pnpm install
pnpm exec wrangler login
pnpm exec wrangler d1 create handroll-db               # put the database_id it prints in wrangler.jsonc
pnpm exec wrangler kv namespace create OAUTH_KV        # put the id it prints in wrangler.jsonc
pnpm exec wrangler r2 bucket create handroll-app-files
cp .dev.vars.example .dev.vars.deploy                  # fill in the four secrets; git ignores this file
```

Set the routes and `BASE_HOST` as the README says, add the two DNS records, then:

```sh
pnpm build
pnpm exec wrangler d1 migrations apply DB --env="" --remote
pnpm exec wrangler deploy --config web/dist/handroll/wrangler.json --secrets-file .dev.vars.deploy
```

After the first deploy the secrets are on the Worker, and later deploys are `pnpm build && pnpm run deploy`.

## Things you may want to change

- **The landing page** at `/`, for a visitor who is not signed in, is `web/public/landing.html`: one line and a sign-in link.
- **The rate limits** use the namespace ids `1001` and `1002` in `wrangler.jsonc`. They only need to be different from any other rate limit on your account.
- **The AI Gateway's name** is the var `AI_GATEWAY`. The gateway's own page in the dashboard has its logs, rate limits and spend limits, and they apply to every AI call an app script makes.

## Checking a new deploy

`e2e/deploy/check.mjs` goes through a deploy the way you and your agent would, with a headless browser standing in for your phone. Run it from a clone of your copy, after the domain is set and **before you create your own passkey**:

```sh
pnpm install
pnpm exec playwright install chromium        # once
SETUP_SECRET='<your setup secret>' node e2e/deploy/check.mjs https://example.com
```

It prints one `PASS` or `FAIL` line per check:

- the smoke check (`scripts/smoke.mjs`): the health check, the landing page, the super app, the MCP server, the OAuth metadata, and a 404 on a subdomain with no app;
- the first passkey enrols with the setup secret, and a wrong secret enrols nothing;
- an agent connects over MCP with your consent, creates an app, uploads a page, an image and a script, opens the preview on `<app>--preview.example.com` and gets the image back byte for byte. That exercises D1, KV, R2 and the wildcard route;
- the script runs once (the Dynamic Worker loader);
- the script asks the model one question (Workers AI and the AI Gateway). This one fails until you have created the gateway;
- with `--cron` added, the script gets an hourly schedule and the check waits for Cloudflare's cron trigger to run it at the top of the hour. That can take up to 66 minutes.

To check that a push redeploys, change something small in your copy (a word on `web/public/landing.html`), push, and watch the build under the Worker's Builds tab; then load the page.

### Afterwards

The check leaves one app, "Deploy check (test)", and one passkey that only the check holds (in `.deploy-passkey.json`, which git ignores). While any passkey exists, the setup secret opens nothing, so remove the check's passkey before you create your own:

```sh
pnpm exec wrangler d1 execute DB --remote --command "DELETE FROM sessions; DELETE FROM challenges; DELETE FROM passkeys;"
rm .deploy-passkey.json
```

Then open `https://example.com/signin` and enrol with the setup secret. You become the owner of everything already there, including the test app: remove it from its page in the super app.

## The smoke check alone

```sh
node scripts/smoke.mjs https://example.com
```

It needs no secret and changes nothing.
