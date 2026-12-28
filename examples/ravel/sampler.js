// The samplers: every finished level is a picture on a cloth of twelve, and the cloths hang in the menu.
import { lookOf } from './looks.js';
import { MOTIFS, drawMotif } from './stitch.js';
import { PER_CLOTH } from './weave.js';

/** The picture a level earns, by its number from 0, with its article. */
export function motifAt(number) {
  const name = MOTIFS[number % MOTIFS.length];
  return { name, title: `${/^[aeiou]/.test(name) ? 'An' : 'A'} ${name}` };
}

/** A cloth of three by four pictures: those sewn, and dashes where the others will be. */
export function drawSampler(ctx, width, height, cloth, sewn, night = false) {
  const look = lookOf(cloth, night);
  ctx.fillStyle = look.board;
  ctx.fillRect(0, 0, width, height);
  const edge = width * 0.045;
  ctx.strokeStyle = look.loop;
  ctx.lineWidth = edge;
  ctx.strokeRect(edge / 2, edge / 2, width - edge, height - edge);
  ctx.strokeStyle = look.patch;
  ctx.lineWidth = Math.max(1, edge * 0.28);
  ctx.setLineDash([edge * 0.9, edge * 0.7]);
  ctx.strokeRect(edge / 2, edge / 2, width - edge, height - edge);
  ctx.setLineDash([]);
  const [w, h] = [(width - edge * 2.6) / 3, (height - edge * 2.6) / 4];
  const side = Math.min(w, h) * 0.9;
  for (let i = 0; i < PER_CLOTH; i++) {
    const [x, y] = [edge * 1.3 + (i % 3) * w + (w - side) / 2, edge * 1.3 + Math.floor(i / 3) * h + (h - side) / 2];
    const mark = sewn[cloth * PER_CLOTH + i];
    ctx.beginPath();
    ctx.roundRect(x, y, side, side, side * 0.08);
    if (!mark) {
      ctx.fillStyle = look.closed;
      ctx.fill();
      continue;
    }
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    drawMotif(ctx, motifAt(cloth * PER_CLOTH + i).name, x, y, side, { gold: mark === 'g' ? look.gold : '' });
  }
}

/** The cloths as a row, the one under way first. */
export function showSampler(list, sewn, night) {
  const last = Math.floor(sewn.length / PER_CLOTH);
  list.replaceChildren(
    ...Array.from({ length: last + 1 }, (_, i) => {
      const cloth = last - i;
      const item = document.createElement('li');
      const canvas = document.createElement('canvas');
      const { name } = lookOf(cloth, night);
      const done = Math.min(PER_CLOTH, sewn.length - cloth * PER_CLOTH);
      canvas.role = 'img';
      canvas.ariaLabel = `${name} cloth, ${done} of ${PER_CLOTH} pictures`;
      const state = document.createElement('small');
      state.textContent = done === PER_CLOTH ? 'Finished' : `${done} of ${PER_CLOTH}`;
      item.append(canvas, name, state);
      // Drawn when it is scrolled to: there may be fifty.
      new IntersectionObserver((seen, watch) => {
        if (!seen.some((s) => s.isIntersecting)) return;
        watch.disconnect();
        [canvas.width, canvas.height] = [312, 416];
        drawSampler(canvas.getContext('2d'), 312, 416, cloth, sewn);
      }).observe(canvas);
      return item;
    }),
  );
}
