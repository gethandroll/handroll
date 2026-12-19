// A dot that follows your finger and a ring to catch it in. Keep the shape and change the game: the rules go in
// `step`, which runs 120 times a second on any screen, and the drawing in `draw`, once a frame.
import { createLoop } from '/_handroll/lib/loop@1.0.0/index.js';
import { drag } from '/_handroll/lib/pointer@1.0.0/index.js';

const canvas = document.getElementById('game');
const scoreEl = document.getElementById('score');
const ctx = canvas.getContext('2d');

const DOT = 18;
const RING = 34;
const dot = { x: 0, y: 0 };
const aim = { x: 0, y: 0 };
let score = 0;
let width = 0;
let height = 0;

/** Where the ring is for a score: the middle first, then round it, so the next is always somewhere else. */
const ring = () => {
  const turn = score * 2.4;
  const far = Math.min(score, 1) * 0.3;
  return { x: width / 2 + Math.cos(turn) * width * far, y: height / 2 + Math.sin(turn) * height * far };
};

/** The canvas holds the screen's pixels, up to twice the CSS size; drawing stays in CSS pixels. */
function resize() {
  const first = width === 0;
  const scale = Math.min(window.devicePixelRatio, 2);
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (first) {
    dot.x = aim.x = width / 2;
    dot.y = aim.y = height * 0.8;
  }
}

function step() {
  // Follow the aim, a fifth of the way each step.
  dot.x += (aim.x - dot.x) * 0.2;
  dot.y += (aim.y - dot.y) * 0.2;
  const target = ring();
  if (Math.hypot(dot.x - target.x, dot.y - target.y) < RING - DOT / 2) {
    scoreEl.textContent = String(++score);
  }
}

function draw() {
  ctx.fillStyle = '#10151f';
  ctx.fillRect(0, 0, width, height);
  const target = ring();
  ctx.strokeStyle = '#f5b942';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(target.x, target.y, RING, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#4cc9f0';
  ctx.beginPath();
  ctx.arc(dot.x, dot.y, DOT, 0, Math.PI * 2);
  ctx.fill();
}

resize();
window.addEventListener('resize', resize);
const follow = (p) => {
  aim.x = p.x;
  aim.y = p.y;
};
drag(canvas, { start: follow, move: follow });
createLoop(step, draw).start();
