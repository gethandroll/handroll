// The iOS app's side of the notifications switch (push.ts), and what keeps the device's registration true. Loaded only
// inside the app.
import { call } from './api';
import { pushRegister, pushRegistered, pushRemoved, pushStatus } from './native-push-bridge';

export { pushStatus };

/** Removes a registration from the server, then tells the wrapper. Throws when the server did not answer 204. */
async function remove(token: string, session: string | null, own: boolean) {
  await call('/s/push/native', 'DELETE', own ? { token } : { token, session });
  if (session) await pushRemoved(token, session);
}

/** Asks iOS for permission and registers the device: whether it is on, or refused in iOS Settings. */
export async function register(): Promise<'on' | 'off' | 'blocked'> {
  const got = await pushRegister();
  if (!got) return 'off';
  if ('denied' in got) return 'blocked';
  if ('error' in got) throw new Error(got.error);
  await call('/s/push/native', 'POST', { token: got.token, bundle_id: got.bundle_id, environment: got.environment });
  await pushRegistered(got.token);
  return 'on';
}

/** Takes this device off. */
export async function unregister(): Promise<void> {
  const status = await pushStatus();
  if (status?.token) await remove(status.token, status.session, true);
}

/** Once per load: deletes a registration the wrapper holds under a session that is no longer this one. */
export async function tidyPush(): Promise<void> {
  try {
    const stale = (await pushStatus())?.stale;
    if (stale) await remove(stale.token, stale.session, false);
  } catch {
    // Nothing is sent to the wrapper, so the next load tries again.
  }
}

/** The answer, or a refusal when none has come in three seconds. */
const soon = <T>(answer: Promise<T>) => Promise.race([answer, new Promise<never>((_, refuse) => setTimeout(refuse, 3000))]);

/** Before Sign out: deletes this device's registration. Sign out goes ahead whatever this answers, and if nothing does. */
export async function beforeSignOut(): Promise<void> {
  try {
    const status = await soon(pushStatus());
    if (status?.state === 'on' && status.token) await soon(remove(status.token, status.session, true));
  } catch {
    // The registration goes with the session anyway.
  }
}
