# Deploying your own Handroll

Handroll runs as one Cloudflare Worker with D1, KV, R2, Workers AI and Dynamic Workers, on your own Cloudflare account and domain. The Deploy to Cloudflare button in the README sets it up. This page has every step, then what each one does and how to check a new deploy from end to end. In it, `example.com` stands for your domain.

## Before you press the button

1. **The Workers Paid plan** (5 US dollars a month). App scripts run in Dynamic Workers, which the free plan does not have, and the deploy fails without them.
2. **A GitHub or GitLab account.** The button copies the repository into it. That copy is yours: Cloudflare builds and deploys from it on every push.
3. **A domain on the same Cloudflare account**, with nothing else on it that you want to keep. Every app lives on its own subdomain (`recipes--ana.example.com` for the account `ana`, and its draft on `recipes--ana--preview.example.com`), so Handroll takes the whole domain: `example.com` and `*.example.com`. An address on `workers.dev` cannot do this. Pick the domain with care: passkeys are tied to it, so moving to another one later means enrolling again.
4. **Two DNS records on that domain** (Cloudflare dashboard, your domain, DNS). Both are type `AAAA`, content `100::`, proxied (orange cloud): one named `@` and one named `*`. They point nowhere; they only let Cloudflare hand the requests to the Worker. Cloudflare cannot make the `*` record for you, and with both in place your Handroll answers as soon as the deploy ends.
5. **A setup secret**: any long random string, such as a new password from your password manager. Save it there. You type it once to create your first passkey, and it is the way back in if you lose every passkey.

If your account has never used R2, open R2 in the Cloudflare dashboard once and turn it on first.

## What the button asks for

- **`SETUP_SECRET`**: the setup secret you saved.
- **`BASE_HOST`**: your domain, in place of `example.com`.
- **The build command and the deploy command**: leave them as the button fills them in. They run the `build` and `deploy` scripts in `package.json`, and `deploy` sets up the database tables before it deploys.

You may rename the repository, the Worker and the resources, or keep the names it offers.

## After you deploy

1. **Check the domain.** Open `https://example.com/signin`. If the sign-in page is there, go to the next step. If it is not, open `wrangler.jsonc` in your copy of the repository: where `BASE_HOST` still says `example.com`, put your domain, then commit and push. Cloudflare builds and deploys again in a few minutes. Do this in the file and not in the dashboard: every deploy sets the vars from the file again.
2. **Create your passkey.** On the sign-in page, enter the setup secret where it asks for the setup code, and let your phone or computer make a passkey. That makes you the owner. From then on the setup secret opens nothing while a passkey exists.
3. **Connect your agent**, as [the README](../README.md#connect-your-agent) says.

One thing is optional: **AI in app scripts.** A script you allow to use a model reaches Workers AI through an AI Gateway. Create one named `handroll-scripts` in the dashboard (AI, then AI Gateway). The deploy does not make it, and until it exists a script's AI call fails. Everything else works without it.

## What the Deploy to Cloudflare button does

1. It copies the repository into your GitHub or GitLab account. The copy is a new repository, not a fork.
2. It reads `wrangler.jsonc` and makes what the Worker needs on your account: a D1 database (`DB`), a KV namespace (`OAUTH_KV`) and an R2 bucket (`FILES`). It writes their ids into `wrangler.jsonc` in your copy, in place of the placeholder zeros. Workers AI (`AI`), the script loader (`LOADER`), the rate limits and the five-minute cron trigger need nothing made: they come with the deploy.
3. It asks for the one secret in `.dev.vars.example`, `SETUP_SECRET`, and for the one var in `wrangler.jsonc`, `BASE_HOST`, with the descriptions from `package.json`.
4. It connects your copy to Workers Builds, which runs the `build` script and then the `deploy` script of `package.json`, now and on every later push. `deploy` applies the database migrations in `migrations/`, then deploys the Worker and gives it the secrets it lacks (`scripts/deploy.mjs`).

## The domain, the routes and the other settings

The domain is written in one place, the var `BASE_HOST` in `wrangler.jsonc`:

- **The routes.** The build (`vite.config.ts`) routes the Worker on `example.com/*` and `*.example.com/*`, read from `BASE_HOST`. While `BASE_HOST` says `example.com` it makes no routes. To set routes yourself, add `routes` to `wrangler.jsonc`: the build then leaves them alone.
- **The super app's host, the passkey domain and the contact that push services see** all come from it (`src/host.ts`).
- **Every other var has a default** in `vite.config.ts` (`DEFAULT_VARS`), which is why `wrangler.jsonc` names only `BASE_HOST` and the button asks for nothing else. To change one, add it to `vars` in `wrangler.jsonc`.

## The secrets nobody chooses

A Handroll has three secrets besides the setup secret: `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, the key pair for notifications, and `SECRETS_KEY`, under which keys you save for outside services are encrypted. The first deploy makes them and puts them on the Worker. Later deploys see that the Worker has them and leave them alone.

They are kept on the Worker and nowhere else, and nobody can read them back. If you delete the Worker and deploy again, the new one gets new keys: every phone has to turn notifications on again, and every key you saved for an outside service has to be saved again. Your apps and records are not affected.

To hold the keys yourself, make a set on your computer with `node scripts/secrets.mjs`, save it, and put each of the three on the Worker with `pnpm exec wrangler secret put <NAME>` before any phone turns notifications on and before you save a key for an outside service.

## What the button does not make

- **DNS records.** You add the two records. A route needs a proxied DNS record, and the build's access to your account cannot edit DNS.
- **The AI Gateway.** Create `handroll-scripts` by hand if you want AI in app scripts.
- **Versions in git.** Handroll can also keep app versions as git commits in Cloudflare Artifacts. This config leaves that off and has no Artifacts binding.

## Before the domain is set

A deploy whose `BASE_HOST` still says `example.com` has no routes. It answers on `<worker>.<your-subdomain>.workers.dev`, and every page there is a 404: Handroll answers only on the domain in `BASE_HOST`. Nothing is broken. Set the domain and it comes to life.

Running on the `workers.dev` address alone is not supported. The super app and the MCP server would work there if you put that host in the vars, but no app could ever open, because `workers.dev` has no wildcard subdomains, and passkeys made there would not work on the real domain later.

A subdomain (`apps.example.com`, with apps on `*.apps.example.com`) works the same way with one more cost: Cloudflare's free certificate covers `*.example.com` but not `*.apps.example.com`, so you would need an Advanced Certificate for it. A whole domain is simpler.

## Moving to another domain

Passkeys are tied to the domain, so one made on the old domain does not work on the new one. Add the two DNS records to the new domain, change `BASE_HOST`, push, then remove the old passkeys and enrol again with the setup secret. You keep your apps and records.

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
```

Put your domain in `BASE_HOST` in `wrangler.jsonc`, add the two DNS records, then:

```sh
pnpm build
SETUP_SECRET='<your setup secret>' pnpm run deploy
```

`deploy` applies the database migrations, deploys the Worker, and gives it the setup secret and the three secrets it makes itself. After the first deploy the secrets are on the Worker, and later deploys are `pnpm build && pnpm run deploy`.

## Updating

Your copy does not follow the repository it was copied from. That repository gets a new snapshot from time to time; to take one, in a clone of your copy:

```sh
git remote add template https://github.com/gethandroll/handroll.git   # once
git fetch template
git rm -rq . && git checkout template/main -- .    # every file as the new snapshot has it
git checkout HEAD -- wrangler.jsonc                 # but keep your own config: your ids and your domain
git diff template/main -- wrangler.jsonc            # see whether the snapshot's config gained anything yours lacks
git commit -m "Update Handroll" && git push
```

The push deploys it, and new database migrations are applied before the new code goes live. If you have changed the code yourself, merge instead: `git merge template/main --allow-unrelated-histories` the first time, and plain `git merge template/main` after that.

## Things you may want to change

- **The landing page** at `/`, for a visitor who is not signed in, is `web/public/landing.html`: one line and a sign-in link.
- **The rate limits** use the namespace ids `1001` to `1005` in `wrangler.jsonc`. They only need to be different from any other rate limit on your account.
- **The AI Gateway's name** is the var `AI_GATEWAY`, `handroll-scripts` unless you add it to `vars`. The gateway's own page in the dashboard has its logs, rate limits and spend limits, and they apply to every AI call an app script makes.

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
