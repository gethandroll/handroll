import { pushHandler } from './native';

// The iOS app's notifications, through its `handrollPush` handler, which answers each message. Outside the app, and in builds of it made
// before notifications, each answers null. Only web/src/native-push.tsx imports this, so a browser never downloads it. `session` is the sha-256 hex of the session cookie a registration was made under.

/** The wrapper's answer to `push.status`. */
/** `token` and `session` are this device's registration when `on`, else null. `stale` is one kept under a session that is no longer the signed-in one. */
export type PushStatus = {
  state: 'on' | 'off' | 'denied';
  token: string | null;
  session: string | null;
  stale: { token: string; session: string } | null;
};
/** The wrapper's answer to `push.register`: a token to send to the server, a refusal, or why registering failed. */
export type PushToken = { token: string; bundle_id: string; environment: 'production' | 'sandbox' } | { denied: true } | { error: string };

async function ask<T>(message: Record<string, unknown>): Promise<T | null> {
  const handler = pushHandler();
  if (!handler) return null;
  return (await handler.postMessage(message)) as T;
}

/** Whether this device gets notifications for the signed-in session, and any registration left from an earlier one. */
export const pushStatus = () => ask<PushStatus>({ type: 'push.status' });
/** Asks iOS for permission and a device token. */
export const pushRegister = () => ask<PushToken>({ type: 'push.register' });
/** Tells the wrapper the server registered `token` under the signed-in session. Sent only on the server's 201. */
export const pushRegistered = (token: string) => ask<Record<string, never>>({ type: 'push.registered', token });
/** Tells the wrapper the server no longer has `token` under `session`. Sent only on the server's 204. */
export const pushRemoved = (token: string, session: string) => ask<Record<string, never>>({ type: 'push.removed', token, session });
