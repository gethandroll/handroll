// Boarding passes, vouchers and other papers: chosen on a phone, sent to Handroll, and fetched to every phone ahead of the
// day they are needed. Whether one is on this phone is looked up where Handroll's service worker keeps files, never assumed.
import { handroll } from '/_handroll/client.js';
import { blobs } from '/blobs.js';
import { button, h, icon, redraw, toast } from '/page.js';
import { bookings, changed, leadsTo, notedFiles, papers, removing, saveDraft, draft, store, titleOf } from '/state.js';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'application/pdf'];
const LARGEST = 10_000_000;
const LONGEST = 2600; // pixels: a code on a pass still scans, and a photo fits the limit
const here = new Set(); // ids of files found on this phone
let looked = false;
let fetching = null;
let asked = false; // a paper may have come since the run under way began

const urlOf = (id) => `/api/files/${encodeURIComponent(id)}`;
const kept = async (id) => {
  try {
    return !!(await (await caches.open('files')).match(urlOf(id)));
  } catch {
    return false;
  }
};

/** A picture in a form every phone shows and within the limit; a PDF as it is. */
async function ready(file) {
  if (file.type === 'application/pdf') return file;
  let picture;
  try {
    picture = await createImageBitmap(file);
  } catch {
    if (TYPES.includes(file.type)) return file;
    throw new Error(`${file.name || 'That file'} is not a picture or a PDF this phone can read.`);
  }
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  if (scale === 1 && TYPES.includes(file.type) && file.size < LARGEST / 4) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return (await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))) ?? file;
}

/** Keeps the files on this phone, then sends them. Each is a record of its own, so two phones can add at once. */
export async function addPapers(files, booking) {
  for (const file of files) {
    try {
      const blob = await ready(file);
      if (blob.size > LARGEST) throw new Error(`${file.name || 'That file'} is over 10 MB, the most Handroll keeps in one file.`);
      const id = crypto.randomUUID();
      const safe = await blobs.put(id, blob);
      here.add(id);
      const name = (file.name ?? '').replace(/\.[^.]{1,5}$/, '').trim().slice(0, 120) || (blob.type === 'application/pdf' ? 'PDF' : 'Picture');
      store.create('paper', { name, file: id, booking }, { file: true });
      toast(safe ? `${name} is on this phone.` : `${name} is not kept on this phone yet. Leave Jaunt open until it is sent.`, null, '', 4000);
    } catch (error) {
      toast(error.message, null, '', 12_000);
    }
  }
}

/** A button that opens the phone's own chooser. */
export function chooser(label, booking) {
  const input = h('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, class: 'file' });
  input.addEventListener('change', () => {
    addPapers([...input.files], booking);
    input.value = '';
  });
  return h('label', { class: 'btn quiet pick' }, icon('plus'), h('span', {}, label), input);
}

/** `here`, `away`, or `unknown` before this phone has looked. */
export const whereIs = (paper) => (here.has(paper.data.file) ? 'here' : looked ? 'away' : 'unknown');
export const whereWords = (paper) => ({ here: 'On this phone', away: fetching ? 'Coming to this phone' : 'Not on this phone yet', unknown: '' })[whereIs(paper)];

/** Fetches what this phone lacks, and lets go of its own copy of what Handroll and the offline store both have. */
export function fetchAhead() {
  asked = !!fetching;
  fetching ??= (async () => {
    const before = [...here].join();
    const list = papers();
    const unsent = store.files();
    const own = new Set(await blobs.keys());
    for (const { data } of list) {
      if (await kept(data.file)) {
        here.add(data.file);
        if (own.has(data.file) && !unsent.has(data.file)) await blobs.drop(data.file);
      } else if (own.has(data.file)) here.add(data.file);
      else here.delete(data.file);
    }
    looked = true;
    if ([...here].join() !== before || !before) changed();
    if (store.status().net !== 'ok') return;
    const needed = new Set([...list.map((p) => p.data.file), ...unsent, ...notedFiles()]);
    for (const id of own) if (!needed.has(id)) await blobs.drop(id);
    // Only through the service worker is a file kept for later.
    if (!navigator.serviceWorker?.controller) return;
    for (const { data } of list) {
      if (unsent.has(data.file) || (await kept(data.file))) continue;
      try {
        const res = await fetch(urlOf(data.file));
        await res.arrayBuffer();
      } catch {}
      if (await kept(data.file)) {
        here.add(data.file);
        if (own.has(data.file)) await blobs.drop(data.file);
        changed();
      }
    }
  })().finally(() => {
    fetching = null;
    changed();
    if (asked) fetchAhead();
  });
  return fetching;
}

/** The rows of some papers, and the button that adds one. */
export function paperList(list, booking) {
  return h(
    'div',
    { class: 'papers' },
    list.map((p) =>
      h('a', { class: 'paper', href: `#paper/${p.id}`, 'data-key': p.id }, icon('paper'), h('span', { class: 'grow' }, h('b', {}, p.data.name), h('small', {}, [whereWords(p), store.unsent(p.id) && 'not sent yet'].filter(Boolean).join(', ')))),
    ),
    chooser(list.length ? 'Add another' : 'Add a pass or voucher', booking),
  );
}

async function bytesOf(paper) {
  const own = await blobs.get(paper.data.file);
  if (own) return own;
  const res = await fetch(urlOf(paper.data.file));
  if (!res.ok) throw Object.assign(new Error(), { status: res.status });
  const blob = await res.blob();
  if (await kept(paper.data.file)) here.add(paper.data.file);
  return blob;
}

/** One paper, whole and as large as the screen, for a scanner at a gate. */
export function paperScreen(root, id, { leave }) {
  const sheet = h('div', { class: 'sheet' }, h('p', { class: 'hint' }, 'Opening…'));
  const head = h('div');
  const foot = h('div');
  root.append(head, sheet, foot);
  let blob = null;
  let url = null;
  let gone = false;

  const draw = async () => {
    const paper = store.get(id);
    try {
      blob = await bytesOf(paper);
    } catch (error) {
      if (gone) return;
      sheet.replaceChildren(h('p', { class: 'hint' }, error.status === 404 ? 'Handroll no longer has this file. Add it again.' : 'This one is not on this phone, and there is no answer from Handroll. It opens here once there is a connection.'), button('Try again', draw, { class: 'btn' }));
      return;
    }
    if (gone) return;
    url = URL.createObjectURL(blob);
    if (blob.type !== 'application/pdf') {
      const img = h('img', { src: url, alt: paper?.data.name ?? 'Paper' });
      img.onerror = () => sheet.replaceChildren(h('p', { class: 'hint' }, 'This phone cannot show this picture. Save it to open it elsewhere.'));
      sheet.replaceChildren(img);
      return changed();
    }
    try {
      const { getDocument } = await import('/_handroll/lib/pdfjs@6.5.438/index.js');
      const pdf = await getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
      const pages = [];
      for (let n = 1; n <= Math.min(pdf.numPages, 30) && !gone; n++) {
        const page = await pdf.getPage(n);
        const wide = Math.min(sheet.clientWidth || 390, 900) * Math.min(3, Math.max(2, devicePixelRatio));
        const viewport = page.getViewport({ scale: wide / page.getViewport({ scale: 1 }).width });
        const canvas = h('canvas', { role: 'img', 'aria-label': `${paper?.data.name ?? 'PDF'}, page ${n} of ${pdf.numPages}` });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, viewport }).promise;
        pages.push(canvas);
        if (!gone) sheet.replaceChildren(...pages);
      }
      if (pdf.numPages > 30) sheet.append(h('p', { class: 'hint' }, `The first 30 of ${pdf.numPages} pages. Save it to see the rest.`));
      changed();
    } catch {
      sheet.replaceChildren(h('p', { class: 'hint' }, 'This PDF could not be drawn here. Save it to open it in another app.'));
    }
  };
  draw();
  handroll.wakeLock.request(); // it is held out to a scanner in a queue

  const save = async () => {
    const name = `${(store.get(id)?.data.name ?? 'paper').replace(/[/\\:]/g, '-')}.${blob?.type === 'application/pdf' ? 'pdf' : (blob?.type.split('/')[1] ?? 'bin')}`;
    if (blob) await handOver(new File([blob], name, { type: blob.type }));
  };
  const form = `paper:${id}`;
  return {
    update() {
      const paper = store.get(id);
      if (!paper) {
        redraw(head, h('div', { class: 'bar' }, h('a', { href: '#trip', class: 'round', 'aria-label': 'Back' }, icon('back')), h('h1', {}, 'This paper is gone')));
        redraw(foot, h('p', { class: 'hint' }, 'It was deleted.'));
        return;
      }
      const booking = store.get(paper.data.booking);
      redraw(head, h('div', { class: 'bar' }, h('a', { href: booking ? `#b/${booking.id}` : '#trip', class: 'round', 'aria-label': 'Back' }, icon('back')), h('h1', {}, paper.data.name)));
      if (foot.childElementCount) return;
      const name = h('input', { value: draft(form)?.name ?? paper.data.name, maxlength: 120, id: 'paperName', autocomplete: 'off' });
      name.addEventListener('input', () => saveDraft(form, { name: name.value, at: Date.now() }));
      const with_ = h('select', { id: 'paperWith' }, h('option', { value: '' }, 'The whole trip'), bookings().map((b) => h('option', { value: b.id, selected: b.id === leadsTo(paper.data.booking) }, titleOf(b))));
      const change = (patch) => {
        const now = store.get(id);
        if (!now) return;
        const was = Object.fromEntries(Object.keys(patch).map((f) => [f, now.data[f] ?? null]));
        if (Object.keys(patch).some((f) => (patch[f] ?? null) !== was[f])) store.change(now, { patch, was });
      };
      name.addEventListener('change', () => {
        saveDraft(form, null);
        if (name.value.trim()) change({ name: name.value.trim() });
        else name.value = store.get(id)?.data.name ?? '';
      });
      with_.addEventListener('change', () => change({ booking: with_.value || null }));
      foot.append(
        h(
          'div',
          { class: 'pad fields' },
          h('label', {}, 'Name', name),
          h('label', {}, 'Goes with', with_),
          h('div', { class: 'row' }, button('Save a copy', save, { class: 'btn' }), button('Delete paper', () => (removing(`${store.get(id)?.data.name ?? 'It'} is deleted.`, store.get(id)), leave(booking ? `#b/${booking.id}` : '#trip')), { class: 'btn quiet' })),
        ),
      );
    },
    leave() {
      gone = true;
      handroll.wakeLock.release();
      if (url) URL.revokeObjectURL(url);
    },
  };
}

/** Gives a file to the phone: its share sheet where it takes files, else its downloads. */
export async function handOver(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast(`${file.name} is saved with your downloads.`, null, '', 5000);
}
