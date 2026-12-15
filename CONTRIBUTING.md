# Contributing to Handroll

The most useful things you can send are a clear bug report, a deploy that went wrong, and what you wanted Handroll to do that it could not. For a security problem, follow [`SECURITY.md`](SECURITY.md), not an issue.

## How this repository works

Handroll is developed in a private repository and arrives here as snapshots, one commit each, so a pull request here cannot be merged. Open an [issue](https://github.com/gethandroll/handroll/issues); a maintainer makes the change, and it arrives with a later snapshot ([`CHANGELOG.md`](CHANGELOG.md)). A diff or a link to a branch of your copy, in the issue, is welcome as a proposal.

## Reporting a bug

Search the open issues first, then include:

- what you did, what you expected and what happened;
- the commit of this repository your copy is at;
- the device and browser, and the agent (Claude, ChatGPT, Gemini or another) if one was involved;
- the exact text of any error, from the page, the agent or `wrangler tail`;
- for a new deploy that does not work, the output of the check in [`docs/deploy.md`](docs/deploy.md).

Issues are public: leave out your secrets and anything from your records you would not want seen.

## Asking for a change

Say what you were trying to do, not only the feature you have in mind. Handroll stays small on purpose, so some good ideas will get a no, and we will say why.

## Working on your own copy

Set it up as the README's "Develop locally" says. The test suite is not in this repository; it runs on this code before each snapshot. What you can run here:

| Command | Checks |
|---|---|
| `pnpm typecheck` | Makes the `Env` type from `wrangler.jsonc`, then type-checks the Worker and `web/` |
| `pnpm build` | The production build |
| `node scripts/smoke.mjs <origin>` | Probes a running Handroll |
| `node e2e/deploy/check.mjs <origin>` | Goes through a deployed Handroll end to end; [`docs/deploy.md`](docs/deploy.md) says what it needs |

Code sent in an issue is easier to take when:

- it is the simplest thing that fully works, with no compatibility layers or speculative options;
- a new migration is a new numbered file in `migrations/` that only adds to the schema (never edit one that exists), so the code before it still works and a deploy can be rolled back;
- errors say what failed and what to do next;
- a change to how apps behave also changes [`client/guide/`](client/guide/), what an agent reads before it builds an app;
- comments say the fact and the reason, since code is published with them.

You are welcome to use coding agents. You are still the author: read what you send, run the checks yourself, and keep secrets out of prompts, logs and issues.

## License

Your contribution is licensed under the license of the files it changes: the [GNU Affero General Public License v3.0 only](LICENSE), except `client/` and `examples/`, which are MIT (`client/LICENSE`, `examples/LICENSE`). There is no contributor license agreement, and nothing to sign.
