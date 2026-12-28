// Pictures: made small on the phone before they are kept or sent, and shown from small copies this phone keeps, so that a
// wall of them opens at once, with no signal too.
import { handroll } from '/_handroll/client.js';
import { scroller } from './page.js';

/**
 * The longest edge and the quality, tried in turn until a picture is at most MOST bytes. Twelve photos of 3000 by 2250
 * came out at 68 to 149 KB, most of them over 120: ten kept 1280 pixels, and two full of fine detail took 1120 and 960.
 */
const TRIES = [[1280, 0.72], [1280, 0.58], [1120, 0.52], [960, 0.46], [800, 0.4]]; // prettier-ignore
const MOST = 150_000;
/** The shorter edge of the copy a wall shows: a third of a phone's width at three dots a pixel. */
const SMALL = 330;

const jpeg = (canvas, quality) =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('This picture could not be made smaller.'))), 'image/jpeg', quality));
function drawn(source, [sx, sy, sw, sh], width, height) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.max(1, Math.round(width)), Math.max(1, Math.round(height))];
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // a JPEG has nothing behind it
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}
const small = (source, [x, y, w, h]) => {
  const scale = Math.min(1, SMALL / Math.min(w, h));
  return jpeg(drawn(source, [x, y, w, h], w * scale, h * scale), 0.7);
};

/** `{id, blob, thumb}` of a part of a picture. */
async function made(source, part) {
  const [, , w, h] = part;
  let blob;
  for (const [edge, quality] of TRIES) {
    const scale = Math.min(1, edge / Math.max(w, h));
    blob = await jpeg(drawn(source, part, w * scale, h * scale), quality);
    if (blob.size <= MOST) break;
  }
  return { id: crypto.randomUUID(), blob, thumb: await small(source, part) };
}

/** A picture file, the way up it was taken: an <img> is drawn as the camera says it was held. */
export async function fromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await made(img, [0, 0, img.naturalWidth, img.naturalHeight]);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** What the camera shows at this moment, cut as it is seen in its frame. */
export async function fromVideo(video) {
  const { videoWidth: w, videoHeight: h, clientWidth, clientHeight } = video;
  const scale = Math.max(clientWidth / w, clientHeight / h);
  const [sw, sh] = [clientWidth / scale, clientHeight / scale];
  const still = drawn(video, [(w - sw) / 2, (h - sh) / 2, sw, sh], sw, sh); // at once, before the camera moves on
  return made(still, [0, 0, still.width, still.height]);
}

// ---- showing them ----

export function makePictures(keep) {
  const urls = new Map(); // small copies in use
  const broken = new Map(); // pictures that did not load: tried again when there is a signal

  /** The address of the small copy, if this phone has one. */
  async function copyOf(id) {
    const thumb = urls.has(id) ? null : await keep.get('thumbs', id).catch(() => null);
    if (thumb && !urls.has(id)) urls.set(id, URL.createObjectURL(thumb));
    return urls.get(id);
  }

  async function load(img, id) {
    const copy = await copyOf(id);
    if (copy) return void (img.src = copy);
    img.onload = async () => {
      img.onload = null;
      broken.delete(img);
      img.classList.remove('lost');
      try {
        const thumb = await small(img, [0, 0, img.naturalWidth, img.naturalHeight]);
        await keep.write([['thumbs', id, thumb]]);
      } catch {} // no room for a copy: it loads again next time
    };
    img.onerror = () => {
      broken.set(img, id);
      img.classList.add('lost');
    };
    img.src = handroll.files.url(id);
  }
  const near = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        load(target, target.dataset.photo);
      }
    },
    { root: scroller, rootMargin: '800px' },
  );

  return {
    /** An <img> that takes its picture when it comes near the screen. Its place is kept by the page's style. */
    small(id) {
      const img = document.createElement('img');
      img.alt = '';
      img.dataset.photo = id;
      img.decoding = 'async';
      if (urls.has(id)) img.src = urls.get(id);
      else near.observe(img);
      return img;
    },
    /** The whole picture, with the small copy in its place until it is there. */
    async whole(img, id) {
      const own = await keep.get('photos', id).catch(() => null);
      const copy = await copyOf(id);
      if (copy) img.src = copy;
      const full = new Image();
      const src = own ? URL.createObjectURL(own) : handroll.files.url(id);
      full.onload = () => (img.src = src);
      full.onerror = () => {
        if (copy) return;
        broken.set(img, id);
        img.classList.add('lost');
      };
      full.src = src;
    },
    retry() {
      for (const [img, id] of broken) {
        broken.delete(img);
        if (img.isConnected) load(img, id);
      }
    },
  };
}
