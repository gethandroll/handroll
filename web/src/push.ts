// Web Push, for approvals: this device only. The browser holds the subscription; the server keeps a copy, and a
// device finds itself there by the hash of its own endpoint, so no endpoint ever comes back from the server.
import { useEffect, useState } from 'preact/hooks';
import type { PushSubscriptionInput } from '../../src/contract';
import { api, get, send, type Me } from './api';
import { inApp, pushAvailable } from './native';
import { useAction } from './ui';

export const BLOCKED = 'Notifications are blocked for Handroll in this browser. Allow them in the browser’s settings for this site, then come back.';
export const BLOCKED_IOS =
  'Notifications are off for Handroll in iOS Settings. To turn them on, open the Settings app, tap Handroll, then Notifications, and allow them. Then come back here.';
export type PushState = 'checking' | 'unsupported' | 'blocked' | 'off' | 'on';
const hash = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The box that asks for tips in a new person's first four weeks as notifications too, beside a device's switch in Settings and in the question Handroll asks once. */
export const TIPS_PUSH = 'Also send me tips about my apps in my first four weeks, one a week at most';
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** `zone` is where tips come as notifications, in the person's daytime; null for cards alone. */
export const chooseTips = (on: boolean, zone: string | null) => send(api.tips.$put({ json: { on, zone } }));

/** Where this browser keeps whose notifications it gets: the id of who turned them on here. */
const WHOSE = 'handroll.push';
const myId = async () => ((await get.me()) as Me).id;
const tell = async (sub: PushSubscription, id: string) => {
  const { endpoint, keys } = sub.toJSON();
  await send(api.push.$post({ json: { endpoint: endpoint!, keys: keys as PushSubscriptionInput['keys'] } }));
  try {
    localStorage.setItem(WHOSE, id);
  } catch {} // no storage: the next load tells again all the same
};

/**
 * A browser with notifications on says so once it is signed in, so that the server keeps them under this session: signing
 * out ended them there, and only there. Someone else signed in here now gives them up instead, so neither gets the
 * other's, and chooses for themselves. Never rejects: where there is no push, there is nothing to tell.
 */
export const tellPush = async () => {
  try {
    const sub = await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
    if (!sub) return;
    const id = await myId();
    let whose: string | null = null;
    try {
      whose = localStorage.getItem(WHOSE);
    } catch {}
    if (whose && id && whose !== id) await sub.unsubscribe();
    else await tell(sub, id);
  } catch {}
};

/**
 * Whether this device gets Handroll's notifications, and the switch: Settings' checkbox and the question Handroll asks
 * once (notify-ask.tsx) share it. Inside the iPhone and iPad app it goes through the app's bridge, in code a browser
 * never downloads (native-push.ts); a build of the app without notifications reads as unsupported.
 */
export function usePush() {
  const [state, setState] = useState<PushState>('checking');
  const [key, setKey] = useState('');
  const act = useAction();
  const app = pushAvailable();
  useEffect(() => {
    void act
      .run(async () => {
        if (app) {
          const status = await (await import('./native-push')).pushStatus();
          return setState(status?.state === 'denied' ? 'blocked' : (status?.state ?? 'off'));
        }
        if (inApp() || !('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return setState('unsupported');
        // The registration main.tsx makes: asking again gives the same one, and says so when a browser refuses it,
        // where `ready` would never answer.
        const [reg, info] = await Promise.all([navigator.serviceWorker.register('/sw.js').catch(() => null), tellPush().then(get.push)]);
        if (!reg) return setState('unsupported');
        setKey(info.public_key);
        const sub = await reg.pushManager.getSubscription();
        const mine = sub && (await hash(sub.endpoint));
        setState(Notification.permission === 'denied' ? 'blocked' : mine && info.devices.some((d) => d.endpoint_hash === mine) ? 'on' : 'off');
      })
      .then((done) => done || (app && setState('off')));
  }, []);
  const subscribe = async (): Promise<PushState> => {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
    const sub = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    await tell(sub, await myId());
    return 'on';
  };
  // The switch moves at once and moves back if it could not be done. The browser only asks for permission in answer
  // to a tap, so `requestPermission` is the first thing the tap does. `then` runs once the device is really on, and
  // never when permission was refused. The answer is false when something failed, which `act.error` says.
  const turnOn = async (then?: () => Promise<unknown>) => {
    let next: PushState = 'off';
    setState('on');
    const done = await act.run(async () => {
      next = app ? await (await import('./native-push')).register() : await subscribe();
      if (next === 'on') await then?.();
    });
    setState(next);
    return done;
  };
  const turnOff = () => {
    setState('off');
    void act
      .run(async () => {
        if (app) return (await import('./native-push')).unregister();
        const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
        if (sub) {
          await send(api.push.$delete({ json: { endpoint: sub.endpoint } }));
          await sub.unsubscribe();
        }
      })
      .then((done) => done || setState('on'));
  };
  return { state, turnOn, turnOff, act };
}
