#!/usr/bin/env node
// Deploys the built Worker, and gives it the secrets it lacks. `pnpm run deploy` runs this after the migrations, on
// your computer and in Workers Builds alike.
//
// GENERATED names the secrets nobody has to choose: the Web Push key pair and the key that saved connector keys are
// encrypted under. A Worker that has none gets fresh ones with its deploy; one that has them keeps them, so they are
// made once. They are kept on the Worker and nowhere else. To bring your own, or to give a new Worker its
// SETUP_SECRET from your computer, set the variable of that name when you run this.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { secrets } from './secrets.mjs';

export const GENERATED = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'SECRETS_KEY'];
const PAIR = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'];

/**
 * The secrets to send with this deploy, by name: each one the Worker lacks, from `given` (the environment) or else
 * from `made` (a fresh set). SETUP_SECRET is never made here. Throws when the result would split the key pair.
 */
export function toSend(onWorker, given, made) {
  const count = (from) => PAIR.filter((name) => from(name)).length;
  if (count((name) => onWorker.includes(name)) === 1) throw new Error(`the Worker has one of ${PAIR.join(' and ')} and not the other. Put the missing half back with \`wrangler secret put\`, or delete the one it has to get a new pair (which ends every phone's notifications)`);
  if (count((name) => given[name]) === 1) throw new Error(`set both ${PAIR.join(' and ')}, or neither: they are one key pair`);
  const send = {};
  for (const name of ['SETUP_SECRET', ...GENERATED]) {
    if (onWorker.includes(name)) continue;
    const value = given[name] || (GENERATED.includes(name) ? made[name] : undefined);
    if (value) send[name] = value;
  }
  return send;
}

if (import.meta.filename === process.argv[1]) {
  const fail = (message) => {
    console.error(`deploy: ${message}`);
    process.exit(1);
  };
  // The build writes the Worker's config into web/dist/<Worker name>/, and a deployer may have renamed the Worker.
  const dist = 'web/dist';
  const configs = (existsSync(dist) ? readdirSync(dist) : []).map((dir) => join(dist, dir, 'wrangler.json')).filter((path) => existsSync(path));
  if (configs.length !== 1) fail(`expected one built Worker config in ${dist}/*/wrangler.json and found ${configs.length}. Run \`pnpm build\` first`);
  const [config] = configs;

  // The names of the secrets on the Worker. Only "there is no such Worker yet" counts as none: any other failure
  // stops the deploy, so that a Worker's keys are never replaced because a request failed.
  let onWorker;
  try {
    onWorker = JSON.parse(execFileSync('wrangler', ['secret', 'list', '--config', config, '--format', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).map((secret) => secret.name);
  } catch (e) {
    const output = `${e.stdout ?? ''}${e.stderr ?? ''}`;
    if (!/Worker "[^"]*" not found/.test(output)) fail(`could not read which secrets the Worker has, so nothing was deployed:\n${output || e.message}`);
    onWorker = [];
  }

  let send;
  try {
    send = toSend(onWorker, process.env, secrets());
  } catch (e) {
    fail(e.message);
  }
  const names = Object.keys(send);
  const made = names.filter((name) => GENERATED.includes(name) && !process.env[name]);
  if (made.length) console.log(`deploy: made ${made.join(', ')} for this Worker. They are kept on the Worker and nowhere else.`);
  const dir = mkdtempSync(join(tmpdir(), 'handroll-deploy-'));
  try {
    const file = join(dir, 'secrets.json');
    if (names.length) writeFileSync(file, JSON.stringify(send), { mode: 0o600 });
    execFileSync('wrangler', ['deploy', '--config', config, ...(names.length ? ['--secrets-file', file] : [])], { stdio: 'inherit' });
  } catch (e) {
    process.exitCode = e.status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
