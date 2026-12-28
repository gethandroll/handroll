// A country as a small flat map, for the lists and the picker.
import { INK, LINE_COLOURS } from './glyphs.js';
import { COLS, D, ROWS, W } from './land.js';

const PAPER = {
  clover: ['#00aef0', '#ffe27a', '#8fe03a', '#22b14c', '#0b7a6b'],
  saffron: ['#00a7b5', '#fff2ad', '#ffcb2e', '#fb7420', '#bd2b38'],
  heather: ['#2a62f2', '#ffdf8f', '#63dca4', '#9a5cf5', '#5a22b8'],
  fjord: ['#1250d8', '#d9f26b', '#25c48a', '#0a8272', '#ffffff'],
  lagoon: ['#0fd0cf', '#fff4c2', '#4fdc7c', '#0ba382', '#ff6b72'],
  maple: ['#1c7ff0', '#ffe9a6', '#cfe63c', '#f7572a', '#a5184c'],
};

export function drawMap(canvas, land, state = null) {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d');
  const small = document.createElement('canvas');
  small.width = COLS;
  small.height = ROWS;
  const tiny = small.getContext('2d');
  const picture = tiny.createImageData(COLS, ROWS);
  const rgb = PAPER[land.theme].map((hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)));
  for (let i = 0; i < land.ground.length; i++) {
    const f = land.ground[i];
    const c = rgb[f < 0 ? 0 : f < 1 ? 1 : f < 2 ? 2 : f < 4 ? 3 : 4];
    picture.data.set([...c, 255], i * 4);
  }
  tiny.putImageData(picture, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, w, h);
  const x = (v) => ((v + W / 2) / W) * w;
  const y = (v) => ((v + D / 2) / D) * h;
  const unit = w / W;
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [i, line] of (state?.lines ?? []).entries())
    for (const pts of line?.legs ?? []) {
      ctx.beginPath();
      for (let k = 0; k < pts.length; k += 2) ctx.lineTo(x(pts[k]), y(pts[k + 1]));
      ctx.strokeStyle = INK;
      ctx.lineWidth = unit * 1.7;
      ctx.stroke();
      ctx.strokeStyle = LINE_COLOURS[i];
      ctx.lineWidth = unit * 1.05;
      ctx.stroke();
    }
  for (const t of state ? state.towns.map((s) => land.towns[s.site]) : land.towns.slice(0, 12)) {
    ctx.beginPath();
    ctx.arc(x(t.x), y(t.z), unit * 0.95, 0, 7);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = unit * 0.5;
    ctx.stroke();
  }
}
