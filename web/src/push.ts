// Web Push, for approvals: this device only. The browser holds the subscription; the server keeps a copy, and a
// device finds itself there by the hash of its own endpoint, so no endpoint ever comes back from the server.
import { useEffect, useState } from 'preact/hooks';
import type { PushSubscriptionInput } from '../../src/contract';
import { api, get, send } from './api';
import { useAction } from './ui';

export const BLOCKED = 'Notifications are blocked for Handroll in this browser. Allow them in the browser’s settings for this site, then come back.';
export type PushState = 'checking' | 'unsupported' | 'blocked' | 'off' | 'on';
const hash = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Whether this device gets Handroll's notifications, and the switch: Settings' checkbox and Home's offer share it. */
export function usePush() {
  const [state, setState] = useState<PushState>('checking');
  const [key, setKey] = useState('');
  const act = useAction();
  const ready = () => navigator.serviceWorker.ready;
  useEffect(() => {
    void act.run(async () => {
      if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return setState('unsupported');
      const [reg, info] = await Promise.all([ready(), get.push()]);
      setKey(info.public_key);
      const sub = await reg.pushManager.getSubscription();
      const mine = sub && (await hash(sub.endpoint));
      setState(Notification.permission === 'denied' ? 'blocked' : mine && info.devices.some((d) => d.endpoint_hash === mine) ? 'on' : 'off');
    });
  }, []);
  // The switch moves at once and moves back if it could not be done. The browser only asks for permission in answer
  // to a tap, so `requestPermission` is the first thing the tap does.
  const turnOn = () => {
    let subscribed = false;
    setState('on');
    void act
      .run(async () => {
        if ((await Notification.requestPermission()) !== 'granted') return;
        const sub = await (await ready()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
        const { endpoint, keys } = sub.toJSON();
        await send(api.push.$post({ json: { endpoint: endpoint!, keys: keys as PushSubscriptionInput['keys'] } }));
        subscribed = true;
      })
      .then(() => setState(subscribed ? 'on' : Notification.permission === 'denied' ? 'blocked' : 'off'));
  };
  const turnOff = () => {
    setState('off');
    void act
      .run(async () => {
        const sub = await (await ready()).pushManager.getSubscription();
        if (sub) {
          await send(api.push.$delete({ json: { endpoint: sub.endpoint } }));
          await sub.unsubscribe();
        }
      })
      .then((done) => done || setState('on'));
  };
  return { state, turnOn, turnOff, act };
}
