// The grant screen's script: confirm with the Handroll passkey, then the server sets the app's cookie.
import { startAuthentication } from '@simplewebauthn/browser';

const button = document.getElementById('confirm');
const status = document.getElementById('status');

async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error?.message ?? `The server answered ${res.status}`);
  return json;
}

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Waiting for your passkey…';
  let asked = 0;
  try {
    const { challenge_id, options } = await post('/auth/grant/options', {});
    asked = Date.now();
    const response = await startAuthentication({ optionsJSON: options });
    await post('/auth/grant/verify', { challenge_id, response });
    status.textContent = 'Confirmed. Opening…';
    location.reload();
  } catch (error) {
    // A browser inside another app often may not use passkeys: it refuses at once, as no one cancelling a prompt can.
    status.textContent = error.name !== 'NotAllowedError' ? error.message : Date.now() - asked < 1000 ? 'No passkey prompt opened. If this page is inside another app, open it in Safari or Chrome and try again.' : 'That was cancelled. Try again when you are ready.';
    button.disabled = false;
  }
});
