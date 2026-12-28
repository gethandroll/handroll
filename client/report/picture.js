// A picture of the page as the person sees it, drawn on a canvas from the boxes and words on screen.
//
// It is drawn by this code, not copied: the page is walked, and each box's background, border, image, canvas and text
// is painted where the layout put it, clipped to the viewport and to the boxes whose overflow is hidden. Stacking
// contexts are painted in the browser's order, so that what is under a box on screen is under it here. Gradients,
// shadows, background images and pseudo-elements are left out. Copying the page into an SVG would take everything, but
// it breaks under the app page's policy.
//
// What a person typed is never read. A field (input, textarea, select, anything editable) is a hatched box, and so is
// what a page masks, blurs or cuts to a shape, everything under [data-private], an iframe, and an image or video from another site, which would also make the canvas
// unreadable. Text comes only from text nodes, never from attributes such as alt or title.
//
// What lies under frosted glass (backdrop-filter) is blurred on screen, so under the glass's own colour, border and
// words the picture has one flat colour, the average of what was there. A lighter blur or a mosaic could be read back.

const MAX_BYTES = 100_000; // LIMITS.report_picture_bytes in src/contract.ts: the JPEG, before base64
const MAX_WIDTH = 780;
const FRAME_MS = 2000; // for the first frame, which a busy phone can be slow to give; a hidden page has none
const WAIT_MS = 500; // after it, for a frame in which a game's canvas can be read

const FIELDS = new Set(['input', 'textarea', 'select', 'iframe', 'embed', 'object', 'frame', 'fencedframe']);
const TEXT_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
const UNSET = new Set(['', 'none', 'read-only']);
const CLEAR = /^transparent$|^rgba\(.*,\s*0\)$|\/\s*0\)$/;

/** What is inside `document.body` as a JPEG in base64, or null when it could not be drawn. */
export async function picture() {
  try {
    if (document.documentElement.hasAttribute('data-private')) return null;
    let shot = await inFrame(performance.now() + FRAME_MS);
    const end = performance.now() + WAIT_MS;
    // A WebGL canvas without preserveDrawingBuffer is empty outside the frame that drew it: try the next frames.
    while (shot?.unread && document.visibilityState === 'visible' && performance.now() < end) shot = await inFrame(end);
    if (!shot) return null;
    const { canvas } = shot;
    return same(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data) ? null : encode(canvas);
  } catch {
    return null;
  }
}

/**
 * Draws in the next animation frame, after the page's own callbacks for it (they were asked for before this one), or
 * when `end` comes first.
 */
function inFrame(end) {
  return new Promise((resolve) => {
    let frame = 0;
    const go = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      try {
        resolve(draw());
      } catch {
        resolve(null);
      }
    };
    const visible = document.visibilityState === 'visible';
    const timer = setTimeout(go, visible ? Math.max(0, end - performance.now()) : 0);
    if (visible) frame = requestAnimationFrame(go);
  });
}

function draw() {
  const body = document.body;
  if (!body) return null;
  const W = innerWidth;
  const H = innerHeight;
  const scale = Math.min(devicePixelRatio || 1, MAX_WIDTH / W);
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(MAX_WIDTH, Math.round(W * scale));
  canvas.height = Math.round(H * scale);
  // Read back whole for the flat test and the JPEG: a canvas kept in memory reads back much faster than one on the GPU.
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.scale(canvas.width / W, canvas.height / H);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, W, H);
  // The root's background fills the screen; when it has none, the body's does, and the body box then paints none.
  const rootBg = getComputedStyle(document.documentElement).backgroundColor;
  const bodyBg = getComputedStyle(body).backgroundColor;
  const base = CLEAR.test(rootBg) ? bodyBg : rootBg;
  if (!CLEAR.test(base)) {
    c.fillStyle = base;
    c.fillRect(0, 0, W, H);
  }
  const view = [0, 0, W, H];
  const shot = { canvas, unread: false, area: W * H, range: document.createRange(), animated: animations(), hatch: hatchPattern(c) };
  const root = layer();
  walk(body, { flow: root.flow, stack: root, top: root, cell: false, clip: view, abs: view, view, alpha: 1, skipBg: base === bodyBg }, shot);
  paint(root, c);
  return shot;
}

const layer = () => ({ flow: [], below: [], above: [] });

/** Paints a stacking layer: negative z-index first, then the flow, then z-index 0 and up, each in tree order. */
function paint(l, c) {
  const order = (list) => list.sort((a, b) => a.z - b.z).forEach((x) => paint(x.layer, c));
  order(l.below);
  for (const op of l.flow) {
    c.save();
    c.beginPath();
    c.rect(op.clip[0], op.clip[1], op.clip[2] - op.clip[0], op.clip[3] - op.clip[1]);
    c.clip();
    c.globalAlpha = op.alpha;
    try {
      op.run(c, op.clip);
    } catch {
      // one thing that cannot be drawn leaves its place empty
    }
    c.restore();
  }
  order(l.above);
}

function walk(el, state, shot) {
  if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return; // SVG and MathML are not drawn
  if (/^handroll-(report|update)$/.test(el.localName)) return; // Handroll's own: the tab, inside the app's open dialog (index.js), and the notice
  const style = getComputedStyle(el);
  if (style.display === 'none') return;
  const alpha = state.alpha * Number(style.opacity);
  if (!alpha) return;
  const tag = el.localName;
  const boxless = style.display === 'contents'; // it has no place in the paint order, whatever its style says
  const position = boxless ? 'static' : style.position;
  const glass = !boxless && blurs(style.backdropFilter ?? style.webkitBackdropFilter);
  const onTop = el.matches(':modal,:popover-open') || el === document.fullscreenElement; // in the browser's top layer, over any z-index
  // A z-index counts on a positioned box and on what a flex or grid box lays out.
  const z = onTop ? Infinity : boxless || style.zIndex === 'auto' || (position === 'static' && !state.cell) ? null : Number(style.zIndex);
  let { flow, stack } = state;
  if (onTop) stack = state.top;
  let clip = position === 'fixed' ? state.view : position === 'absolute' ? state.abs : state.clip;
  const context = z !== null || position === 'fixed' || position === 'sticky' || glass || (!boxless && stacks(el, style, shot.animated.get(el)));
  if (position !== 'static' || context) {
    // A positioned box or a stacking context goes over the flow. A context holds the layers inside it; the positioned
    // boxes inside any other box belong to the layer around it.
    const own = layer();
    const z0 = z ?? 0;
    (z0 < 0 ? stack.below : stack.above).push({ z: z0, layer: own });
    flow = own.flow;
    if (context) stack = own;
  }
  const visible = style.visibility === 'visible';
  const box = el.getBoundingClientRect();
  // What lies outside the clip is not drawn; its children still may be, as they can overflow it.
  const put = (run) => meets(box, clip) && flow.push({ clip, alpha, run });

  if (editable(el, style) || el.hasAttribute('data-private') || dimmed(style) || closedShadow(el, box, shot)) {
    if (visible) put((c) => hatch(c, box, shot.hatch));
    return;
  }
  if (!boxless && visible) {
    if (glass) put((c, seen) => frost(c, el, box, style, seen));
    if (!(el === document.body && state.skipBg)) put((c) => background(c, box, style));
    put((c) => border(c, box, style));
    if (tag === 'img' || tag === 'video' || tag === 'canvas') {
      if (tag !== 'canvas' && !ownSource(el.currentSrc, tag)) put((c) => hatch(c, box, shot.hatch));
      else put((c) => media(c, el, box, style, shot));
    }
  }
  if (style.overflowX !== 'visible' || style.overflowY !== 'visible') clip = meet(clip, paddingBox(box, style));
  const cell = boxless ? state.cell : /flex|grid/.test(style.display);
  const inner = { ...state, flow, stack, cell, clip, alpha, abs: position === 'static' ? state.abs : clip, skipBg: false };
  // What content-visibility hides, such as hidden=until-found, and a closed <details> still answer with boxes.
  const children =
    style.contentVisibility === 'hidden'
      ? []
      : tag === 'details' && !el.open
        ? [el.querySelector(':scope > summary')].filter(Boolean)
        : el.shadowRoot
          ? el.shadowRoot.childNodes
          : tag === 'slot'
            ? el.assignedNodes({ flatten: true })
            : el.childNodes;
  for (const node of children) {
    if (node.nodeType === 1) walk(node, inner, shot);
    else if (node.nodeType === 3 && visible) text(node, style, inner, shot);
  }
}

/** Whether a person types here: a field, or anything a page made one of. */
const editable = (el, style) =>
  FIELDS.has(el.localName) ||
  el.isContentEditable ||
  TEXT_ROLES.has(el.getAttribute('role')?.toLowerCase()) ||
  !UNSET.has(style.webkitUserModify ?? '') ||
  !UNSET.has(style.webkitTextSecurity ?? '');

const blurs = (filter) => /blur\(|url\(/.test(filter ?? '');

/**
 * Whether a box is a stacking context whatever its position: nothing inside it goes over what is over it. `animated` names
 * the properties an animation holds, which count at any value. One wrongly taken for a context would be painted over
 * glass it is under, so for words in a line, where browsers differ and a transform does nothing, only what shows counts.
 */
function stacks(el, style, animated) {
  const set = (...values) => values.some((v) => !['', 'none', 'normal', 'auto', 'flat'].includes(v ?? ''));
  if (Number(style.opacity) < 1 || dimmed(style) || set(style.filter, style.mixBlendMode)) return true;
  if (style.display === 'inline' && !['img', 'video', 'canvas'].includes(el.localName)) return false;
  return (
    style.isolation === 'isolate' ||
    set(style.transform, style.translate, style.scale, style.rotate, style.perspective, style.transformStyle, style.offsetPath, style.viewTransitionName) ||
    /paint|layout|strict|content/.test(style.contain ?? '') ||
    /opacity|filter|isolation|clip-?path|mask|blend|transform|translate|scale|rotate|perspective|offset-?path/i.test(
      `${style.willChange ?? ''} ${animated ?? ''}`,
    )
  );
}

/** The elements an animation holds, also one that has ended and fills, each with the names of what it changes. */
function animations() {
  const held = new Map();
  for (const { effect } of document.getAnimations())
    if (effect?.target && !effect.pseudoElement)
      held.set(effect.target, `${held.get(effect.target) ?? ''} ${effect.getKeyframes().flatMap(Object.keys).join(' ')}`);
  return held;
}

/** Whether the screen shows this less clearly than its text reads: blurred, cut to a shape or masked, as a balance is until it is tapped. */
const dimmed = (style) => blurs(style.filter) || !UNSET.has(style.clipPath ?? '') || !UNSET.has(style.maskImage ?? style.webkitMaskImage ?? '');

/**
 * A custom element whose shadow root is closed shows content that cannot be read: one with a size and nothing of its
 * own children on screen is taken to be that, and hatched.
 */
function closedShadow(el, box, shot) {
  if (el.shadowRoot || !el.localName.includes('-') || !box.width || !box.height) return false;
  for (const node of el.childNodes) {
    if (node.nodeType === 1 && node.getClientRects().length) return false;
    if (node.nodeType === 3 && /\S/.test(node.data)) {
      shot.range.selectNodeContents(node);
      if (shot.range.getClientRects().length) return false;
    }
  }
  return true;
}

/** Whether a picture or video's source is this app's own, so that drawing it leaves the canvas readable. */
function ownSource(src, tag) {
  if (!src) return tag === 'video'; // a video with no source plays a stream the page made itself
  const url = new URL(src, location.href);
  return url.origin === location.origin || url.protocol === 'data:' || url.protocol === 'blob:';
}

function text(node, style, state, shot) {
  const data = node.data;
  const start = data.search(/\S/);
  if (start < 0) return;
  const end = data.length - /\s*$/.exec(data)[0].length;
  const range = shot.range;
  range.setStart(node, start);
  range.setEnd(node, end);
  const rects = range.getClientRects();
  if (!rects.length) return;
  if (![...rects].some((r) => meets(r, state.clip))) return;
  const pre = /^(pre|break-spaces)/.test(style.whiteSpace);
  const runs = [];
  const add = (s, r) => {
    if (r.width && meets(r, state.clip)) runs.push([s, r]);
  };
  if (rects.length === 1) add(pre ? data.slice(start, end) : data.slice(start, end).replace(/\s+/g, ' '), rects[0]);
  else
    for (const word of data.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const r = range.getClientRects()[0];
      if (r) add(word[0], r);
    }
  if (!runs.length) return;
  const transform = style.textTransform;
  const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const colour = style.webkitTextFillColor || style.color;
  const spacing = style.letterSpacing;
  state.flow.push({
    clip: state.clip,
    alpha: state.alpha,
    run(c) {
      c.font = font;
      c.fillStyle = colour;
      if (spacing !== 'normal' && 'letterSpacing' in c) c.letterSpacing = spacing;
      for (let [s, r] of runs) {
        if (transform === 'uppercase') s = s.toUpperCase();
        else if (transform === 'lowercase') s = s.toLowerCase();
        else if (transform === 'capitalize') s = s.replace(/(^|\s)\S/g, (x) => x.toUpperCase());
        const m = c.measureText(s);
        const ascent = m.fontBoundingBoxAscent ?? r.height * 0.8;
        const descent = m.fontBoundingBoxDescent ?? r.height * 0.2;
        c.fillText(s, r.left, r.top + (r.height - ascent - descent) / 2 + ascent, r.width + 1);
      }
    },
  });
}

/**
 * Draws a picture, video or canvas into its content box, as its object-fit places it. One the canvas could not read
 * back is hatched. A canvas that covers most of the screen, a game's, and is one flat colour may be a WebGL one read
 * outside its frame: the shot is marked to be tried again.
 */
function media(c, el, box, style, shot) {
  const [x, y, w, h] = contentBox(box, style);
  const iw = el.naturalWidth ?? el.videoWidth ?? el.width;
  const ih = el.naturalHeight ?? el.videoHeight ?? el.height;
  if (!iw || !ih || w <= 0 || h <= 0 || (el.localName === 'video' && el.readyState < 2)) return;
  const game = el.localName === 'canvas' && w * h > shot.area / 2;
  let pixels;
  try {
    pixels = sample(el, game ? 64 : 1);
  } catch {
    return hatch(c, box, shot.hatch);
  }
  if (game && same(pixels)) shot.unread = true;
  let [dx, dy, dw, dh] = [x, y, w, h];
  const fit = style.objectFit;
  if (fit === 'contain' || fit === 'cover') {
    const s = (fit === 'contain' ? Math.min : Math.max)(w / iw, h / ih);
    [dw, dh] = [iw * s, ih * s];
    [dx, dy] = [x + (w - dw) / 2, y + (h - dh) / 2];
  }
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.drawImage(el, dx, dy, dw, dh);
  c.restore();
}

function background(c, box, style) {
  if (CLEAR.test(style.backgroundColor)) return;
  c.fillStyle = style.backgroundColor;
  c.beginPath();
  rounded(c, box, style);
  c.fill();
}

/**
 * Covers what is painted under a pane of frosted glass with its average colour. The cover is whole even where the pane
 * is see-through, and never smaller than the pane: its corners are cut only when all four are alike and the layout's size
 * is the one on screen, since a transform can make them smaller than the style says, or swap them.
 */
function frost(c, el, box, style, clip) {
  const { a, d } = c.getTransform();
  const [x0, y0, x1, y1] = meet([box.left, box.top, box.right, box.bottom], clip);
  const [x, y] = [Math.floor(x0 * a), Math.floor(y0 * d)];
  const { data } = c.getImageData(x, y, Math.ceil(x1 * a) - x, Math.ceil(y1 * d) - y);
  const sum = [0, 0, 0];
  let n = 0;
  // One pixel in seven is enough for an average, and quick on a pane that fills the screen.
  for (let i = 0; i < data.length; i += 28, n++) for (let k = 0; k < 3; k++) sum[k] += data[i + k];
  c.globalAlpha = 1;
  c.fillStyle = `rgb(${sum.map((v) => Math.round(v / n)).join()})`;
  c.beginPath();
  // The last is how browsers with corner-shape spell a round one.
  const alike = /^[\d.]+(px|%)$/.test(style.borderRadius) && ['', 'round', 'superellipse(1)'].includes(style.cornerShape ?? '');
  if (alike && Math.abs(box.width - el.offsetWidth) < 1 && Math.abs(box.height - el.offsetHeight) < 1) rounded(c, box, style);
  else c.rect(box.left, box.top, box.width, box.height);
  c.fill();
}

function border(c, box, style) {
  const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({
    w: style[`border${s}Style`] === 'none' || style[`border${s}Style`] === 'hidden' ? 0 : parseFloat(style[`border${s}Width`]),
    colour: style[`border${s}Color`],
  }));
  if (sides.every((s) => !s.w || CLEAR.test(s.colour))) return;
  const [t, r, b, l] = sides;
  const even = sides.every((s) => s.w === t.w && s.colour === t.colour);
  if (even && /[1-9]/.test(style.borderRadius)) {
    // A rounded border of one width and colour: the outer shape less the inner one.
    c.fillStyle = t.colour;
    c.beginPath();
    rounded(c, box, style);
    rounded(c, { left: box.left + t.w, top: box.top + t.w, width: box.width - 2 * t.w, height: box.height - 2 * t.w }, style, t.w);
    c.fill('evenodd');
    return;
  }
  const strip = (s, x, y, w, h) => {
    if (!s.w || CLEAR.test(s.colour)) return;
    c.fillStyle = s.colour;
    c.fillRect(x, y, w, h);
  };
  strip(t, box.left, box.top, box.width, t.w);
  strip(b, box.left, box.bottom - b.w, box.width, b.w);
  strip(l, box.left, box.top, l.w, box.height);
  strip(r, box.right - r.w, box.top, r.w, box.height);
}

/** Adds a box's outline, with its corner radii less `inset`, to the current path. */
function rounded(c, box, style, inset = 0) {
  const { left: x, top: y, width: w, height: h } = box;
  if (w <= 0 || h <= 0) return;
  const radius = (v) => {
    const n = parseFloat(v) || 0;
    return Math.max(0, (v.endsWith('%') ? (n * Math.min(w, h)) / 100 : n) - inset);
  };
  const radii = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map(radius);
  if (c.roundRect && radii.some(Boolean)) c.roundRect(x, y, w, h, radii);
  else c.rect(x, y, w, h);
}

const edges = (style, kinds) => ['Top', 'Right', 'Bottom', 'Left'].map((s) => kinds.reduce((sum, k) => sum + (parseFloat(style[k.replace('*', s)]) || 0), 0));

function paddingBox(box, style) {
  const [t, r, b, l] = edges(style, ['border*Width']);
  return [box.left + l, box.top + t, box.right - r, box.bottom - b];
}

function contentBox(box, style) {
  const [t, r, b, l] = edges(style, ['border*Width', 'padding*']);
  return [box.left + l, box.top + t, box.width - l - r, box.height - t - b];
}

const meets = (r, clip) => r.right > clip[0] && r.left < clip[2] && r.bottom > clip[1] && r.top < clip[3];
const meet = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];

function hatchPattern(c) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 8;
  const t = tile.getContext('2d');
  t.fillStyle = '#e4e4e4';
  t.fillRect(0, 0, 8, 8);
  t.strokeStyle = '#b4b4b4';
  t.lineWidth = 2;
  t.beginPath();
  for (const o of [-8, 0, 8]) {
    t.moveTo(o, 8);
    t.lineTo(o + 8, 0);
  }
  t.stroke();
  return c.createPattern(tile, 'repeat');
}

function hatch(c, box, pattern) {
  c.fillStyle = pattern;
  c.fillRect(box.left, box.top, box.width, box.height);
}

/** The pixels of a picture, video or canvas drawn at n by n. It throws when they cannot be read: drawing it would make ours unreadable too. */
function sample(source, n) {
  const copy = document.createElement('canvas');
  copy.width = copy.height = n;
  const c = copy.getContext('2d', { willReadFrequently: true });
  c.drawImage(source, 0, 0, n, n);
  return c.getImageData(0, 0, n, n).data;
}

/** Whether every pixel is the same colour. */
function same(data) {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const first = pixels[0];
  for (let i = 1; i < pixels.length; i++) if (pixels[i] !== first) return false;
  return true;
}

/** The canvas as a JPEG of at most MAX_BYTES: lower quality first, then smaller, else null. */
function encode(canvas) {
  for (let source = canvas; source.width >= 200; source = smaller(source)) {
    for (const quality of [0.8, 0.6, 0.4]) {
      const url = source.toDataURL('image/jpeg', quality);
      if (!url.startsWith('data:image/jpeg;base64,')) return null;
      const b64 = url.slice(23);
      if (b64.length * 0.75 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0) <= MAX_BYTES) return b64;
    }
  }
  return null;
}

function smaller(source) {
  const next = document.createElement('canvas');
  next.width = Math.round(source.width * 0.75);
  next.height = Math.round(source.height * 0.75);
  next.getContext('2d').drawImage(source, 0, 0, next.width, next.height);
  return next;
}
