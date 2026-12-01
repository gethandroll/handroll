#!/usr/bin/env node
// Prints a fresh VAPID key pair (RFC 8292) for Web Push, as `NAME=value` lines:
//   VAPID_PUBLIC_KEY   the P-256 public key, uncompressed (65 bytes), base64url
//   VAPID_PRIVATE_KEY  its private scalar (32 bytes), base64url
// Locally:   node scripts/vapid.mjs >> .dev.vars
// Deployed:  node scripts/vapid.mjs, then put each value in with `wrangler secret put NAME`.
// A new pair silently ends every existing subscription, so make one per environment and keep it.
import { generateKeyPairSync } from 'node:crypto';

const { d, x, y } = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]);
console.log(`VAPID_PUBLIC_KEY=${publicKey.toString('base64url')}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
