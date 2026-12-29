# Security

## Reporting a vulnerability

Report privately with [Report a vulnerability](https://github.com/gethandroll/handroll/security/advisories/new) on this repository's Security tab, which opens an advisory only the maintainers can see. Do not open a public issue, pull request or discussion.

Include what you can of:

- what an attacker can do, and as whom (no session, an installed app's token, a preview token, a connected agent, or an app's script);
- the host and route, or the MCP tool, involved;
- steps or a script to reproduce it, against a local copy if you can;
- the commit of this repository you tested.

A clear description is enough, without a working exploit.

## What to expect

| | |
|---|---|
| Acknowledgement | Within 3 business days |
| Accept or decline, with our severity | Within 10 business days |
| Fix | We aim for 30 days for critical or high, 90 for others |
| Updates and credit | Until it is fixed; credit in the advisory unless you would rather not |
| Disclosure | Please keep details private until a fix is published or 90 days have passed, whichever comes first. If a fix needs longer, we will say why and agree a date with you |

These are commitments of effort from a very small team, not a service-level agreement. There is no bug bounty.

## Supported versions

Only the latest commit on `main` is supported; a fix arrives as a new snapshot. An older snapshot, or a copy you have changed, is not: update to the latest `main`. If you run your own copy, deploying fixes is up to you ([`docs/deploy.md`](docs/deploy.md), "Updating"). Advisories name the commit that fixes each issue, and [`CHANGELOG.md`](CHANGELOG.md) says what each snapshot brought.

## Scope

In scope:

- The Worker in `src/`: the records API, sign-in and passkeys, app and preview tokens, approvals, the MCP server and agent OAuth, push, scripts and their sandbox, `Egress`, connector keys and connections.
- The super app in `web/` and the platform files in `client/` that every app origin serves (the data client, the service worker, the grant and install pages).
- How app origins are isolated from each other and from the super app: cookies, content security policy, preview hosts.
- `migrations/`, and the configuration and deploy steps this repository ships (`wrangler.jsonc`, the `deploy` script in `package.json`, [`docs/deploy.md`](docs/deploy.md)).

Out of scope:

- An app's own front-end code and script, unless the platform lets it reach beyond what the platform promises (another app, another owner, a key, an approval).
- The example apps in `examples/`, except where they show a platform flaw.
- A deployment run by someone else, and anything from how they configured it. Tell the person who runs it.
- Cloudflare, GitHub, the browsers' push services, Workers AI and the agents themselves (Claude, ChatGPT, Gemini). Report those to their owners.
- Denial of service, volume or load testing, and spam to a sign-up form.
- Social engineering, phishing and physical attacks.
- Automated scanner reports with no shown impact, missing headers with no exploit, and clickjacking of pages that hold no action.
- The risks under "Known and accepted" below, unless you find a way past their limits.

## Testing safely

- Test against your own local copy (`pnpm dev`, see "Develop locally" in the README) or your own deployment, where you hold the setup secret.
- On a deployment that is not yours, the maintainers' included, do not try to read, change or delete data that is not yours, enrol a passkey or guess the setup secret. Stop as soon as you reach data that is not yours, and tell us what you saw.
- Do not run load tests or anything that degrades a service for others.

## Safe harbor

If you make a good-faith effort to follow this policy, we will consider your research authorised, we will not pursue or support legal action against you for it, and we will work with you to fix the issue. Good faith means you avoid privacy violations, data destruction and service disruption, touch only data and accounts that are yours, and give us a reasonable chance to fix the problem before you disclose it. If unsure, ask first through the private report.

This covers the code in this repository and the copy the maintainers run, not someone else's deployment.

## The security model in brief

- **Four kinds of caller.** The owner, by a passkey session on the super app's host. An app's pages, by a token that reaches only that app's kinds of record. An agent, by an OAuth 2.1 grant over MCP, held to the apps its owner chose. An app's script, limited to its own app and the grants the owner approved. The caller is checked again on every call.
- **Sign-in.** Passkeys only, with user verification required. Every assertion's origin is checked against the host it arrived on, and a token is issued only for that origin's app. The first passkey needs the setup secret and works only while no passkey exists; later passkeys need a signed-in session and a fresh passkey confirmation.
- **Tokens.** Sessions, installed-app tokens and preview tokens are opaque, stored only as hashes and revoked at once. They live in `__Host-` cookies that are HttpOnly and Secure. A preview token lasts an hour, for one app. An agent's access ends the moment the owner revokes it.
- **Origin isolation.** Each app has its own subdomain and its draft another, so an app cannot touch another app or the super app, and a draft cannot disturb the installed app's cache or queued writes. On app origins the content security policy limits scripts, styles and network requests to the app's own origin.
- **Approvals.** Creating an app, changing its name, icon or accent, changing what it stores or what the phone may do, any change that adds to a script's grants and publishing a new version wait for the owner's yes on the passkey-protected super app, unless they turn that approval off. No agent, app or script can approve anything. Turning one of those off, letting a script use a saved key, opening sign-up, and making an invite or recovery link need a fresh passkey confirmation.
- **Undo.** Every write and delete is logged and can be reversed for 90 days; a record in the trash can always be restored. Deletes are soft; only the owner can purge. Each account's additions to the log are capped daily.
- **Scripts.** Each run is a separate Dynamic Worker with no database, secrets or network of its own. It acts only while its run is in flight, for its own app, within its approved grants.
- **Connector keys and connections.** Encrypted with AES-GCM under the `SECRETS_KEY` secret, bound to owner, name and host. Saving one needs a fresh passkey confirmation. No route or tool returns a key. One is decrypted for two requests only, both https with no redirects followed: `Egress`'s, to the exact host it was saved for, and `src/core/secrets.ts`'s, to the service, to trade, renew or end it.
- **Outbound requests.** The Worker reaches outside only for: the browsers' and Apple's push services; Cloudflare Turnstile, to check a sign-up without an invite; Stripe, to sell, change and cancel plans; Cloudflare Browser Run, when an agent runs a draft in the platform's browser; Workers AI for a script granted a model; a script's own `fetch` through `Egress` to its approved hosts; a public https address an agent names for a picture, checked again at each redirect; the token address, metadata and revocation address of a connected service; the metadata document of an agent's client, and the signing keys it names; and, where versions are kept in git, a push to the app's repository in Cloudflare Artifacts.

## Known and accepted

A report that shows a way past these limits is in scope.

- An agent you connect can read everything you store, or only the apps you choose, and saved web content can steer it. Owner-only approvals, soft deletes and undo limit the damage to what can be reversed.
- A manipulated agent could publish code that leaks an app's records. The policy does not stop code written to get out: a redirect, a prerender link, a cached page, a window at a Cloudflare address, a listed picture or WebRTC.
- An agent can have a picture fetched from any public address, so a manipulated one can send data out: 200 addresses a day of 300 characters. Each stays in the app's history for 90 days, also past a purge.
- A copy someone gives you by link runs their code, live once you add it, so could send out what you keep.
- App pages may load pictures from `IMAGE_SITES` (`src/contract.ts`), which see the viewer's IP address.
- Once you approve a script's permissions, any script code an agent publishes uses them: any request they allow to the services they name, with your key and the app's records.
- A service that writes a connector key back changed in a way Handroll does not look for, or a piece at a time, shows it to the script that called it. Handroll takes the key out of a host's answer as it was sent, JSON-escaped, URL-encoded and in base64.
