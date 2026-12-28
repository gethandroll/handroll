// The camera, to take one picture after another and to read labels. Both work without it: pictures come from the phone's
// own camera or its library, and a label's code can be typed.
import { button, count, h, placeToast } from './page.js';
import { fromFile, fromVideo } from './pictures.js';

/** Turns the camera on in a <video>. The words of the Error it throws are for the person. */
async function start(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser gives apps no camera.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } } });
  } catch (error) {
    if (error.name === 'NotAllowedError') throw new Error('The camera is not allowed for Stowaway. Allow it in the settings of your browser or phone.');
    if (error.name === 'NotFoundError') throw new Error('No camera was found.');
    throw new Error('The camera could not be opened. Another app may be using it.');
  }
  video.srcObject = stream;
  await video.play().catch(() => {});
  return stream;
}

/** A screen of its own over the page, with the camera's picture in it, closed with the camera off. */
function openLens(name, parts, onclose) {
  const video = h('video', { playsinline: true, muted: true, 'aria-hidden': 'true' });
  video.muted = true; // the attribute alone does not count for one made by a script
  const el = h('dialog', { class: 'lens', 'aria-label': name }, video, parts);
  let stream = null;
  let shut = false;
  el.addEventListener('close', () => {
    shut = true;
    stream?.getTracks().forEach((track) => track.stop());
    placeToast();
    el.remove();
    onclose?.();
  });
  document.body.append(el);
  el.showModal();
  placeToast();
  const on = async () => {
    stream = await start(video);
    if (shut) stream.getTracks().forEach((track) => track.stop());
    return stream;
  };
  return { el, video, on, close: () => el.close() };
}

/** The phone gives no light by itself: a button for it where the camera has one. */
function lamp(stream, place) {
  const [track] = stream.getVideoTracks();
  if (!track.getCapabilities?.().torch) return;
  let lit = false;
  const el = button('Light', async () => {
    lit = !lit;
    await track.applyConstraints({ advanced: [{ torch: lit }] }).catch(() => {});
    el.setAttribute('aria-pressed', lit);
  }, { 'aria-pressed': 'false' }); // prettier-ignore
  place.append(el);
}

export const pickFiles = (onpick, { several = true, camera = false } = {}) => {
  const input = h('input', { type: 'file', accept: 'image/*', ...(camera && { capture: 'environment' }) });
  input.multiple = several;
  input.addEventListener('change', () => onpick([...input.files]));
  input.click();
};

/**
 * Takes pictures one after another. `keep(picture)` puts each where it belongs and resolves once this phone has it, to a
 * function that takes it back. With `one`, it closes after the first.
 */
export function openCamera({ into, one = false, keep }) {
  let kept = 0;
  const taken = []; // `{back, image}` of each picture of this session, the last at the end
  const title = h('p', { class: 'into' }, one ? into : `Into ${into}`);
  const said = h('p', { class: 'tally', role: 'status' });
  const top = h('header', {}, h('div', {}, title, said));
  const last = button('', async () => {
    const one = taken.pop();
    if (!one) return;
    showLast();
    await one.back();
    kept--;
    say(`Taken back. ${kept ? `${count(kept, 'thing')} added.` : ''}`);
  }, { class: 'last', 'aria-label': 'Undo the last picture', hidden: true }); // prettier-ignore
  const showLast = () => {
    last.hidden = !taken.length;
    if (taken.length) last.replaceChildren(taken.at(-1).image, h('span', {}, 'Undo'));
  };
  const trouble = h('div', { class: 'trouble', hidden: true });
  const shutter = button('', () => shoot(), { class: 'shutter', 'aria-label': 'Take the picture', disabled: true });
  const say = (text) => (said.textContent = text);
  const lens = openLens('Camera', [
    top,
    trouble,
    h('footer', {},
      h('div', { class: 'side' }, last),
      shutter,
      h('div', { class: 'side' }, button(one ? 'Cancel' : 'Done', () => lens.close(), { class: 'done' }))),
  ]); // prettier-ignore

  async function hold(making) {
    try {
      const picture = await making;
      const back = await keep(picture);
      kept++;
      if (one) return lens.close();
      const image = h('img', { alt: '' });
      image.src = URL.createObjectURL(picture.thumb);
      image.onload = () => URL.revokeObjectURL(image.src);
      taken.push({ back, image });
      showLast();
      say(`${count(kept, 'thing')} added.`);
    } catch (error) {
      say(error.name === 'QuotaExceededError' ? 'This phone has no room left, so the last picture was not kept.' : `The last picture was not kept: ${error.message}`);
    }
  }
  function shoot() {
    if (!lens.video.videoWidth) return;
    navigator.vibrate?.(20);
    lens.el.classList.remove('flash');
    void lens.el.offsetWidth; // so that a quick second one flashes again
    lens.el.classList.add('flash');
    hold(fromVideo(lens.video));
  }
  const files = async (list) => {
    for (const file of list) await hold(fromFile(file).catch(() => Promise.reject(new Error('this browser cannot read it.'))));
  };
  lens
    .on()
    .then((stream) => {
      shutter.disabled = false;
      shutter.focus();
      lamp(stream, top);
    })
    .catch((error) => {
      shutter.hidden = true;
      trouble.hidden = false;
      trouble.append(h('p', {}, error.message), button('Use the phone’s camera app', () => pickFiles(files, { several: false, camera: true })), button('Choose from your photos', () => pickFiles(files, { several: !one })));
    });
}

// ---- reading labels ----

let reader = null;
/** Reads one frame. The browser's own reader where it reads QR codes, else the platform's, which is a megabyte. */
async function makeReader() {
  try {
    const kinds = await BarcodeDetector.getSupportedFormats();
    if (kinds.includes('qr_code')) {
      const own = new BarcodeDetector({ formats: kinds });
      return async (canvas) => (await own.detect(canvas))[0]?.rawValue;
    }
  } catch {} // no such reader here
  const { readBarcodes } = await import('/_handroll/lib/zxing@3.1.8/index.js');
  return async (canvas) => {
    const frame = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return (await readBarcodes(frame, { maxNumberOfSymbols: 1 }))[0]?.text;
  };
}

/** Looks for a label or a barcode until `found(text)` returns true, or a code is typed into the field below. */
export function openScanner({ ask, label, found }) {
  const said = h('p', { class: 'tally', role: 'status' });
  const field = h('input', { id: 'typedCode', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go' });
  const top = h('header', {}, h('div', {}, h('p', { class: 'into' }, ask), said));
  let answer = ''; // stands: a scanner that fails to load after it does not speak over it
  const take = async (text) => {
    const words = await found(text);
    if (words) said.textContent = answer = words;
    else lens.close();
    return !words;
  };
  const form = h('form', { class: 'typed' }, h('label', { for: 'typedCode' }, label), h('div', { class: 'joined' }, field, h('button', { type: 'submit' }, 'Go')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (field.value.trim()) take(field.value);
  });
  let open = true;
  const lens = openLens('Scanner', [top, h('div', { class: 'aim', 'aria-hidden': 'true' }), h('footer', {}, form, button('Close', () => lens.close(), { class: 'done' }))], () => (open = false));
  (async () => {
    lamp(await lens.on(), top);
    said.textContent ||= 'Point it at the label.';
    const read = await (reader ??= makeReader());
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let last = '';
    while (open) {
      const { video } = lens;
      if (video.videoWidth && document.visibilityState === 'visible') {
        const scale = Math.min(1, 1000 / Math.max(video.videoWidth, video.videoHeight));
        [canvas.width, canvas.height] = [Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale)];
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const text = await read(canvas).catch(() => null);
        // The same wrong label in view is told of once.
        if (open && text && text !== last) {
          last = text;
          navigator.vibrate?.(30);
          if (await take(text)) return;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  })().catch((error) => {
    reader = null;
    lens.el.classList.add('blind');
    said.textContent = answer || (error.message.startsWith('Failed to fetch') ? 'The scanner is not on this phone yet and there is no signal. Type the code instead.' : `${error.message} Type the code instead.`);
    field.focus();
  });
}
