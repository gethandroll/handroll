// The iOS app's notifications switch, and what keeps the device's registration true. Loaded only inside the app.
import { useEffect, useState } from 'preact/hooks';
import { call } from './api';
import { pushRegister, pushRegistered, pushRemoved, pushStatus } from './native-push-bridge';
import { Problem, useAction } from './ui';

type State = 'checking' | 'off' | 'on' | 'denied';

/** Removes a registration from the server, then tells the wrapper. Throws when the server did not answer 204. */
async function remove(token: string, session: string | null, own: boolean) {
  await call('/s/push/native', 'DELETE', own ? { token } : { token, session });
  if (session) await pushRemoved(token, session);
}

/** The switch in Settings' Notifications section. */
export function NativePush() {
  const [state, setState] = useState<State>('checking');
  const act = useAction();
  // Outside the wrapper's reach there is nothing registered, so the switch reads as off.
  useEffect(() => {
    void act.run(async () => setState((await pushStatus())?.state ?? 'off')).then((done) => done || setState('off'));
  }, []);
  // The switch moves at once and moves back if it could not be done.
  const turnOn = () => {
    setState('on');
    void act
      .run(async () => {
        const got = await pushRegister();
        if (!got) return setState('off');
        if ('denied' in got) return setState('denied');
        if ('error' in got) throw new Error(got.error);
        await call('/s/push/native', 'POST', { token: got.token, bundle_id: got.bundle_id, environment: got.environment });
        await pushRegistered(got.token);
      })
      .then((done) => done || setState('off'));
  };
  const turnOff = () => {
    setState('off');
    void act
      .run(async () => {
        const status = await pushStatus();
        if (status?.token) await remove(status.token, status.session, true);
      })
      .then((done) => done || setState('on'));
  };
  return (
    <>
      {state === 'denied' ? (
        <p>
          Notifications are off for Handroll in iOS Settings. To turn them on, open the Settings app, tap Handroll, then Notifications, and allow them. Then
          come back here.
        </p>
      ) : (
        <label class="check">
          <input
            type="checkbox"
            checked={state === 'on'}
            disabled={state === 'checking' || act.busy}
            onChange={(e) => (e.currentTarget.checked ? turnOn() : turnOff())}
          />
          Tell me when an agent needs my approval
        </label>
      )}
      {!act.busy && (state === 'off' || state === 'on') && (
        <p class="muted" role="status">
          {state === 'on' ? 'On for this device.' : 'Off for this device. Each of your devices has its own switch.'}
        </p>
      )}
      <Problem>{act.error}</Problem>
    </>
  );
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

/** Before Sign out: deletes this device's registration. Sign out goes ahead whatever this answers. */
export async function beforeSignOut(): Promise<void> {
  try {
    const status = await pushStatus();
    if (status?.state === 'on' && status.token) await remove(status.token, status.session, true);
  } catch {
    // The registration goes with the session anyway.
  }
}
