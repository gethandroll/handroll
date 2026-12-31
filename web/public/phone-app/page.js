// Makes an Android app of an app, for its owner. This page talks to Handroll and never sees the key: that is in the frame
// (sign.js), which tells it only the certificate's digest.
const $ = (id) => document.getElementById(id);
const asked = new URLSearchParams(location.search);
const lost = asked.has('lost');
const colons = (cert) => cert.toUpperCase().match(/../g).join(':');
const dated = (ms) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

async function ask(path, method = 'GET', body) {
  const res = await fetch(path, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => {
    throw new Error('Could not reach Handroll. Check your connection and try again.');
  });
  if (res.status === 401) throw new Error('You are signed out. Sign in to Handroll, then open this page again.');
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(json?.error?.message ?? 'Something went wrong. Try again.');
  return json;
}

/** The owner's passkey. */
async function touch() {
  const { challengeId, options } = await ask('/s/secrets/options', 'POST');
  try {
    const credential = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) });
    return { challengeId, response: credential.toJSON() };
  } catch {
    throw new Error('That was cancelled, so nothing was changed. Try again when you are ready.');
  }
}

async function run(button, failed, work) {
  button.disabled = true;
  failed.textContent = '';
  try {
    await work();
  } catch (error) {
    failed.textContent = error.message;
  }
  button.disabled = false;
}

/** The app's icon, `drawn` wide in the middle of a square picture of `size`: on a tile of the colour `tile`, or on nothing. */
async function picture(svg, size, drawn, tile) {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  root.setAttribute('width', drawn); // Firefox draws no picture that has no size of its own
  root.setAttribute('height', drawn);
  const image = new Image();
  image.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
  await image.decode();
  URL.revokeObjectURL(image.src);
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const pen = canvas.getContext('2d');
  if (tile) {
    pen.fillStyle = tile;
    pen.roundRect(0, 0, size, size, size * 0.23);
    pen.fill();
  }
  pen.drawImage(image, (size - drawn) / 2, (size - drawn) / 2, drawn, drawn);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/** Why this device cannot make one, or nothing when it can. */
function cannot() {
  if (/Android|iPhone|iPad|iPod/.test(navigator.userAgent) || !matchMedia('(any-pointer: fine)').matches) return 'Open this page on a computer to make an Android app.';
  try {
    new CompressionStream('deflate-raw');
    if (PublicKeyCredential.parseRequestOptionsFromJSON && PublicKeyCredential.prototype.toJSON) return '';
  } catch {}
  return 'This browser cannot make an Android app. Open this page in Chrome on a computer.';
}

/** The frame that holds the key, once it is locked in, as the port to it. */
const locked = (how) =>
  new Promise((resolve) => {
    const frame = Object.assign(document.createElement('iframe'), { title: 'The key', src: `/phone-app/sign#${how}` });
    frame.setAttribute('sandbox', 'allow-scripts allow-downloads allow-forms');
    addEventListener('message', function ready({ source, data }) {
      if (source !== frame.contentWindow || data !== 'ready') return;
      removeEventListener('message', ready);
      // From here on no frame may go anywhere but to a `blob:`, which is what saving a file is to Firefox and Safari.
      document.head.append(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: 'frame-src blob:' }));
      const { port1, port2 } = new MessageChannel();
      frame.contentWindow.postMessage('start', '*', [port2]);
      resolve(port1);
    });
    $('frame').append(frame);
  });

function after(made) {
  $('store').hidden = false;
  $('certs').value = made.store_certs.map(colons).join('\n');
  $('end').hidden = made.ended !== null;
  $('end').querySelector('button').hidden = false;
  $('end').querySelector('.said').textContent = '';
}

async function open() {
  const id = asked.get('app');
  if (!id) throw new Error('Open this page from an app of yours in Handroll.');
  const path = `/s/apps/${encodeURIComponent(id)}/phone-app`;
  const { app, suggested, allowed, exported_app: last } = await ask(path);
  document.title = `${app.name} as an Android app · Handroll`;
  for (const at of document.querySelectorAll('[data-is=name]')) at.textContent = app.name;
  const inside = `/apps/${app.host.split('--')[0]}`;
  $('back').href = inside;
  $('back').textContent = `Back to ${app.name}`;
  $('devices').href = `${inside}/devices`;
  $('people').href = `${inside}/people`;

  if (last) after(last);
  const store = $('store').querySelector('form');
  store.addEventListener('submit', (event) => {
    event.preventDefault();
    const said = store.querySelector('.said');
    said.textContent = '';
    void run(store.querySelector('button'), store.querySelector('.error'), async () => {
      const certs = $('certs').value.split('\n').filter((line) => line.trim());
      after(await ask(`${path}/certs`, 'PUT', { certs, ...(await touch()) }));
      said.textContent = 'Saved.';
    });
  });
  const end = $('end').querySelector('button');
  end.addEventListener('click', () =>
    run(end, $('end').querySelector('.error'), async () => {
      await ask(path, 'DELETE');
      end.hidden = true;
      $('end').querySelector('.said').textContent = 'Ended. Making the app again starts it again.';
    }),
  );

  const why =
    cannot() ||
    (!allowed && 'Making an Android app is part of the Pro plan. You can change your plan in Handroll’s settings.') ||
    (!app.published && `${app.name} is not live yet. Publish it first.`);
  if (why) throw new Error(why);

  $('make').hidden = false;
  $('package').value = last?.package ?? suggested;
  if (last) {
    $('last').hidden = false;
    $('last').textContent = `Version ${last.version} was made on ${dated(last.made)}, with the ID ${last.package}.${last.ended ? ' It has ended, and making the next version starts it again.' : ''}`;
    $('id').hidden = true;
    $('lost').hidden = !lost;
    $('same').hidden = lost;
    $('again').href = `/phone-app?app=${app.id}`;
    for (const link of ['lose', 'lose-other']) $(link).href = `/phone-app?app=${app.id}&lost`;
  }

  const load = (path, as) => fetch(path).then((res) => (res.ok ? res[as]() : Promise.reject()));
  const files = Promise.all([
    load('/phone-app/shell.aab', 'arrayBuffer'),
    load(`/s/apps/${app.id}/icon.svg`, 'text')
      // As src/icon-frame.ts does, at 60%: for the front, of the two thirds that Android shows.
      .then(async (svg) => ({ icon: await picture(svg, 192, 116, app.accent), icon_front: await picture(svg, 432, 172), splash: await picture(svg, 512, 308) })),
  ]).catch(() => {
    throw new Error('Part of this page did not load. Check your connection, then open this page again.');
  });
  files.catch(() => {}); // `go` says it
  const port = await locked(!last ? 'new' : lost ? 'lost' : 'open');
  let cert;
  port.onmessage = ({ data }) => {
    if (data.cert) {
      cert = data.cert;
      $('frame').className = 'small';
      const other = last && !lost && cert !== last.upload_cert;
      $(other ? 'other' : 'go').hidden = false;
      if (!other) return;
      $('frame').hidden = true;
      $('same').hidden = true;
      $('other').focus();
    } else if (data.made) {
      $('said').textContent = 'Your files are ready in the box above.';
      $('said').focus();
    } else {
      $('said').textContent = '';
      $('failed').textContent = `The app could not be made: ${data.failed}`;
    }
  };
  const go = $('go').querySelector('button');
  go.addEventListener('click', () =>
    run(go, $('failed'), async () => {
      const [shell, icons] = await files;
      if (!$('package').reportValidity()) return;
      const made = await ask(path, 'POST', { package: $('package').value.trim(), upload_cert: cert, ...(lost && { new_key: true }), ...(await touch()) });
      $('go').hidden = true;
      $('id').hidden = true;
      $('last').hidden = true;
      $('said').textContent = 'Making the app…';
      after(made);
      port.postMessage({ shell, icons, name: app.name, accent: app.accent, host: app.host, package: made.package, version: made.version });
    }),
  );
}

try {
  await open();
} catch (error) {
  $('stop').textContent = error.message;
  $('stop').hidden = false;
}
$('loading').hidden = true;
