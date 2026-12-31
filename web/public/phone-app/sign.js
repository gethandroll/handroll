// The one place where the key that signs an owner's Android app exists: a sandboxed frame of /phone-app that can send
// nothing. Its files have loaded, so it forbids itself every request. The page then lets no frame go to an address, and
// only then sends the port that starts it. A test keeps what no policy closes out of this file and fill.js.
import { digest, fill, newKey, openKey, saveKey } from './fill.js';

const rule = document.createElement('meta');
rule.httpEquiv = 'Content-Security-Policy';
rule.content = "default-src 'none'";
document.head.append(rule);

const $ = (id) => document.getElementById(id);
const page = new URL(location.href).origin;
const how = location.hash.slice(1); // 'open' for the key of the last version, 'new', or 'lost' for a new one in its place

/** A link that saves `data`, which never leaves the browser. */
function offer(words, name, data) {
  const link = document.createElement('a');
  link.className = 'button';
  link.textContent = words;
  link.download = name;
  link.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  const item = document.createElement('li');
  item.append(link);
  $('files').append(item);
}

const pem = (cert) => `-----BEGIN CERTIFICATE-----\n${btoa(String.fromCharCode(...cert)).replace(/.{64}(?=.)/g, '$&\n')}\n-----END CERTIFICATE-----\n`;

function start(port) {
  const form = $(how === 'open' ? 'open' : 'new');
  let key;
  let saved; // the new key as a file
  form.hidden = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    $('failed').textContent = '';
    const password = $(how === 'open' ? 'opens' : 'password').value;
    if (how !== 'open' && password !== $('twice').value) {
      $('failed').textContent = 'The two passwords differ.';
      return;
    }
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      if (how === 'open') key = await openKey(new Uint8Array(await $('file').files[0].arrayBuffer()), password);
      else {
        key = await newKey();
        saved = await saveKey(key, password);
      }
      form.reset();
      form.hidden = true;
      $('said').textContent = how === 'open' ? 'The key is open.' : 'The key is made. You save it together with the app.';
      $('said').focus();
      port.postMessage({ cert: await digest(key) });
    } catch (error) {
      $('failed').textContent = error.message;
      button.disabled = false;
    }
  });
  port.onmessage = async ({ data }) => {
    try {
      const app = await fill(new Uint8Array(data.shell), data, key);
      const name = data.host.split('--')[0];
      if (saved) offer('Save the key', `${name}-android-key.p12`, saved);
      if (how === 'lost') offer('Save its certificate', `${name}-android-certificate.pem`, pem(key.cert));
      offer(`Save version ${data.version}`, `${name}-${data.version}.aab`, app);
      $('said').textContent = saved ? 'Save each file. Without the key you cannot make a next version, and it is gone when you leave this page.' : 'The app is ready.';
      $('files').hidden = false;
      port.postMessage({ made: true });
    } catch (error) {
      port.postMessage({ failed: error.message });
    }
  };
}

addEventListener('message', function begin({ source, origin, ports }) {
  if (source !== parent || origin !== page || !ports[0]) return;
  removeEventListener('message', begin);
  start(ports[0]);
});
parent.postMessage('ready', page);
