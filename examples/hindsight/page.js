// Small tools for the page: elements, messages, a slow shelf in the browser, and pictures made to fit.

export const $ = (id) => document.getElementById(id);
/** An element: attributes by name, `on…` handlers, then its children. */
export function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);
const plurals = new Intl.PluralRules('en');
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${plurals.select(n) === 'one' ? one : many}`;

/** Fills an element again only when what it shows has changed, so a photo does not flicker and a tap is not lost. */
export function paint(el, key, build) {
  const text = JSON.stringify(key);
  if (el.dataset.shows === text) return;
  el.dataset.shows = text;
  el.replaceChildren(...build().filter(Boolean));
}

let fading;
export function toast(text, action, does) {
  clearTimeout(fading);
  const el = $('toast');
  const hide = () => el.replaceChildren();
  el.replaceChildren(h('div', {}, h('span', {}, text), does ? button(action, () => (hide(), does())) : button('✕', hide, { 'aria-label': 'Close message' })));
  fading = setTimeout(hide, does ? 10_000 : 6000);
}

/** IndexedDB as one shelf of named things: slow, and large enough for the whole journal and a photo. */
const opened = new Promise((resolve, reject) => {
  const ask = indexedDB.open('hindsight', 1);
  ask.onupgradeneeded = () => ask.result.createObjectStore('shelf');
  ask.onsuccess = () => resolve(ask.result);
  ask.onerror = () => reject(ask.error);
});
opened.catch(() => {});
const ask = async (mode, does) => {
  const db = await opened;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('shelf', mode);
    const request = does(tx.objectStore('shelf'));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
};
export const shelf = {
  get: (name) => ask('readonly', (s) => s.get(name)),
  set: (name, value) => ask('readwrite', (s) => s.put(value, name)),
  drop: (name) => ask('readwrite', (s) => s.delete(name)),
  names: () => ask('readonly', (s) => s.getAllKeys()),
};

const FITS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
/** A picture at most 1600 pixels long and small enough for Handroll, which takes 10 MB, as every browser shows it. It throws for what this one cannot read as a picture. */
export async function fitted(blob) {
  const picture = await createImageBitmap(blob);
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  if (scale === 1 && FITS.includes(blob.type) && blob.size < 9_000_000) return blob;
  const canvas = h('canvas', { width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)) });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff'; // a JPEG has no transparency
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((resolve, reject) => canvas.toBlob((made) => (made ? resolve(made) : reject(new Error('The picture could not be made smaller.'))), 'image/jpeg', 0.85));
}
