# Changelog

What changed in Handroll, newest first. Each entry is also the message of the commit that brought it.

## Accounts, and every app at its owner's own address

Handroll now has accounts. Each person has a username and signs in with passkeys. The first account is the admin, who invites others with single-use links, makes a recovery link for someone who has lost every passkey, and can suspend an account. Nobody sees another account's apps or records. Adding a passkey now asks for one you already have, a passkey can be removed, and "Sign out everywhere" ends every session.

Every app is now served at `<app>--<username>.example.com`, and its draft at `<app>--<username>--preview.example.com`, so two people can each have an app called `recipes`. The first time you open an app on a device, it sends you to your Handroll to confirm with a passkey, and back.

If you deployed before this: the update makes your account the admin, and you pick a username the next time you sign in. Your apps, records, saved keys and connected agents stay. Each app's old address stops answering, and the sign-ins and notification subscriptions of installed apps are removed. So open each installed app online once before you update, so that nothing is waiting to be sent. After the update, remove it from the home screen, open its new address, install it again and turn notifications on again.

Also new: a script can reach a service whose key buys a short-lived token, such as Garmin's Personal API (`token_path` on a `hosts` grant; `client/guide.md` says how), and an app's new icon shows in Handroll right away.

## A security policy and a contributing guide

`SECURITY.md` says how to report a vulnerability in private, what to expect after you do, what is in scope and which risks are accepted for now. `CONTRIBUTING.md` says how a change reaches this repository: as an issue, since each release arrives here as one snapshot and a pull request cannot be merged.

## The Deploy to Cloudflare button asks for your domain and one secret

The button's form asked for every setting, and would not go on while the ones meant to stay empty were empty. `wrangler.jsonc` now names one setting, `BASE_HOST`, your domain. Every other one has a default in `vite.config.ts`.

The build also makes the two routes from `BASE_HOST`, so there are no routes to write in `wrangler.jsonc`. To set your own, add `routes` there and the build leaves them alone.

The form also asked for four secrets. It now asks for one, the setup secret, which you choose. The deploy makes the key pair for notifications and the key that saved connector keys are encrypted under, for a Worker that lacks them, and never replaces the ones a Worker has (`scripts/deploy.mjs`). `docs/deploy.md` says what that means if you delete the Worker, and how to hold the keys yourself.

For local runs, `node scripts/secrets.mjs > .dev.vars` makes all four secrets. It replaces the script that made only the key pair.

The steps for deploying moved from the README to `docs/deploy.md`, and the two DNS records now come before the button, so a new Handroll answers as soon as its first deploy ends.

If you deployed before this: when you take this version, keep your own `wrangler.jsonc`. Its routes and settings go on working as they are.

## New package releases wait a week

pnpm now resolves only to package releases that are at least a week old (`minimumReleaseAge` in `pnpm-workspace.yaml`), since most malicious releases are pulled from the registry within days. Installing from the lockfile is unchanged. To take a newer release sooner, name the package in `minimumReleaseAgeExclude`.

## Handroll: apps your agent builds, in your own Cloudflare account

The first public release. Your AI agent builds small personal web apps over MCP, you approve each one with a passkey, and the app installs on your phone. Its data lives as typed records in a database in your own Cloudflare account.

The Deploy to Cloudflare button in the README sets up a copy of your own: the Worker, its database, its storage and its secrets. `docs/deploy.md` says what the button needs and what to do after it.
