// Labels: one drawing for the printer, the share sheet and the photo library, black on white so that any printer can do it.
import { $, FACE, h } from './page.js';
import { qr } from './qr.js';
import { fileName, sayCode } from './rules.js';
import { MARKS } from './words.js';

const [WIDTH, HEIGHT] = [1200, 800];
const INK = '#000';

/** The largest size, from `size` down, at which a text fits a width in at most `most` lines; the last is cut if none does. */
function lines(ctx, text, face, size, least, width, most) {
  for (; ; size -= 4) {
    ctx.font = face(size);
    const out = [''];
    for (const word of text.split(/\s+/)) {
      const longer = `${out.at(-1)} ${word}`.trim();
      if (ctx.measureText(longer).width <= width || !out.at(-1)) out[out.length - 1] = longer;
      else out.push(word);
    }
    if (out.length <= most && out.every((line) => ctx.measureText(line).width <= width)) return { size, text: out };
    if (size <= least) {
      const cut = out.slice(0, most).map((line) => {
        let end = [...line];
        while (end.length > 1 && ctx.measureText(`${end.join('')}…`).width > width) end = end.slice(0, -1);
        return end.length < [...line].length ? `${end.join('')}…` : line;
      });
      if (out.length > most && !cut.at(-1).endsWith('…')) cut[most - 1] += '…';
      return { size, text: cut };
    }
  }
}

/** Draws one label: `{code, name, way, marks, link}`. */
export function drawLabel({ code, name, way, marks, link }) {
  const canvas = h('canvas', { width: WIDTH, height: HEIGHT, role: 'img', 'aria-label': `Label ${sayCode(code)}, ${name}` });
  const ctx = canvas.getContext('2d');
  const stencil = (size) => `900 ${size}px ${FACE}`;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = INK;
  // Tape along the top.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, WIDTH, 44);
  ctx.clip();
  for (let x = -60; x < WIDTH + 60; x += 88) {
    ctx.beginPath();
    ctx.moveTo(x + 44, 0);
    ctx.lineTo(x + 88, 0);
    ctx.lineTo(x + 44, 44);
    ctx.lineTo(x, 44);
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, WIDTH - 12, HEIGHT - 12);

  ctx.textBaseline = 'alphabetic';
  ctx.font = stencil(400);
  const wide = ctx.measureText(sayCode(code)).width;
  const size = Math.min(370, (400 * (WIDTH - 90)) / wide); // so low that the QR code has the white it needs around it
  ctx.font = stencil(size);
  ctx.fillText(sayCode(code), (WIDTH - (wide * size) / 400) / 2, 70 + size * 0.74);

  const rows = qr(link);
  const side = 380;
  const dot = Math.floor(side / (rows.length + 4)); // whole pixels, so that its edges are sharp
  const from = 40 + Math.floor((side - dot * rows.length) / 2);
  const down = HEIGHT - 30 - side + Math.floor((side - dot * rows.length) / 2);
  rows.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect(from + x * dot, down + y * dot, dot, dot)));

  const left = 450;
  const room = WIDTH - left - 40;
  const rtl = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(name);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'start';
  const x = rtl ? WIDTH - 40 : left;
  let y = 420;
  const title = lines(ctx, name.toLocaleUpperCase(), stencil, 110, 60, room, 2);
  ctx.font = stencil(title.size);
  for (const line of title.text) ctx.fillText(line, x, (y += title.size * 0.96));
  if (way) {
    const plain = (px) => `600 ${px}px system-ui, sans-serif`;
    const path = lines(ctx, way, plain, 34, 34, room, 1);
    ctx.font = plain(path.size);
    ctx.fillText(path.text[0], x, (y += 52));
  }
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  let at = left;
  ctx.font = stencil(56);
  for (const mark of marks) {
    const text = MARKS[mark].toUpperCase();
    const w = ctx.measureText(text).width + 32;
    if (at + w > WIDTH - 30) break;
    ctx.fillStyle = INK;
    ctx.fillRect(at, HEIGHT - 108, w, 72);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, at + 16, HEIGHT - 52);
    at += w + 14;
  }
  return canvas;
}

const pngOf = (canvas) => new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The label could not be drawn.'))), 'image/png'));
export const pictureOf = async (label) => new File([await pngOf(drawLabel(label))], `${fileName('label', label.code, label.name)}.png`, { type: 'image/png' });

/** Whether this phone can hand a file to its share sheet. */
export const canShare = (file) => {
  try {
    return Boolean(navigator.canShare?.({ files: [file] }));
  } catch {
    return false;
  }
};
export function save(file) {
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Prints a paper of its own instead of the app. Its title is the name a saved PDF gets. */
export async function print(title, look, parts) {
  const paper = $('paper');
  paper.className = look;
  paper.replaceChildren(...parts);
  await Promise.all([...paper.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  const was = document.title;
  document.title = title;
  addEventListener('afterprint', () => (document.title = was), { once: true });
  window.print();
}
/** One picture a label, `size` of them on a page: 8, 2 or 1. */
export async function printLabels(labels, size) {
  const pictures = [];
  for (const label of labels) {
    const img = h('img', { alt: `${sayCode(label.code)} ${label.name}` });
    img.src = URL.createObjectURL(await pngOf(drawLabel(label)));
    pictures.push(img);
  }
  await print(fileName('labels', labels.length === 1 ? labels[0].code : ''), `labels by${size}`, pictures);
  setTimeout(() => pictures.forEach((img) => URL.revokeObjectURL(img.src)), 60_000);
}
