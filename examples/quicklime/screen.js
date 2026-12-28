// Draws the world with WebGL 2: the simulation's picture in crisp cells, the light of what glows spread through the air, and
// the ants, bees and fish as small figures, since one cell of 208 across is less than an eye makes out.
import { HEIGHT, WIDTH } from './engine.js';
import { ACROSS, DOWN, createHaze } from './haze.js';
import { NUMBER } from './substances.js';

const FULL = `#version 300 es
out vec2 at;
void main() { at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(at * 2.0 - 1.0, 0, 1); }`;

/** What glows, and how it spreads: a wide blur across, then down, at half the size of the grid. */
const SPREAD = `#version 300 es
precision highp float;
uniform sampler2D from; uniform vec2 way; uniform bool first;
in vec2 at; out vec4 light;
vec3 lit(vec2 p) {
  if (!first) return texture(from, p).rgb;
  vec4 c = texture(from, p);
  float shine = mod(floor(c.a * 255.0 + 0.5), 128.0) / 127.0;
  return c.rgb * c.rgb * shine;
}
void main() {
  vec3 sum = lit(at) * 0.16;
  for (int i = 1; i <= 9; i++) {
    float d = float(i) * 1.6;
    sum += (lit(at + way * d) + lit(at - way * d)) * 0.16 * exp(-float(i * i) / 26.0);
  }
  light = vec4(sum * 0.72, 1);
}`;

const SHOW = `#version 300 es
precision highp float;
uniform sampler2D cells; uniform sampler2D glow; uniform sampler2D haze; uniform float time; uniform bool calm;
in vec2 at; out vec4 color;
const ivec2 size = ivec2(${WIDTH}, ${HEIGHT});
vec4 cell(ivec2 p) { return texelFetch(cells, clamp(p, ivec2(0), size - 1), 0); }
bool air(vec4 c) { return distance(c.rgb, vec3(28, 11, 61) / 255.0) < 0.004; }
void main() {
  vec2 place = vec2(at.x, 1.0 - at.y) * vec2(size);
  ivec2 p = ivec2(place);
  vec4 c = cell(p);
  vec3 light = texture(glow, vec2(at.x, 1.0 - at.y)).rgb;
  vec3 look;
  if (air(c)) {
    float down = 1.0 - at.y;
    look = mix(vec3(0.07, 0.03, 0.20), vec3(0.20, 0.05, 0.32), down * down);
    look += light * 1.5;
  } else {
    look = c.rgb;
    float a = floor(c.a * 255.0 + 0.5);
    bool wet = a > 127.5;
    float shine = mod(a, 128.0) / 127.0;
    bool open = air(cell(p + ivec2(0, -1)));
    if (wet) {
      look *= 1.0 + 0.07 * sin(float(p.x) * 0.37 + time * 2.1) * sin(float(p.y) * 0.53 - time * 1.4 + float(p.x) * 0.09) * (calm ? 0.0 : 1.0);
      if (open) look = mix(look, vec3(1), 0.38);
    } else {
      if (open) look = mix(look, vec3(1), 0.22);
      if (air(cell(p + ivec2(0, 1)))) look *= 0.72;
    }
    look += light * (1.0 - shine) * 0.55 + c.rgb * shine * 0.25;
  }
  // Where it would flash, the light of the last second instead.
  vec4 calmer = texture(haze, vec2(at.x, 1.0 - at.y));
  color = vec4(mix(calmer.rgb, look, calmer.a), 1);
}`;

const FIGURES = `#version 300 es
in vec4 who; uniform float cell; uniform vec2 size; flat out vec4 figure;
void main() {
  figure = who;
  vec2 p = (who.xy + 0.5) / size;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0, 1);
  gl_PointSize = cell * 8.0;
}`;
const FIGURE = `#version 300 es
precision highp float;
uniform sampler2D sheet; flat in vec4 figure; out vec4 color;
void main() {
  ivec2 p = ivec2(gl_PointCoord * 8.0);
  if (figure.w > 0.5) p.x = 7 - p.x;
  color = texelFetch(sheet, p + ivec2(int(figure.z) * 8, 0), 0);
  if (color.a < 0.5) discard;
}`;

// Eight by eight, looking right: two of each, for the two halves of a step.
const PAINTS = { r: [255, 70, 50], d: [120, 12, 30], y: [255, 214, 0], k: [30, 14, 40], w: [225, 240, 255], o: [255, 140, 0], l: [255, 205, 120] };
const SHEET = [
  ['........', '......d.', '.....d..', '.rr.rrr.', 'rrrrrrk.', '.rr.rr..', 'd.d.d...', '........'],
  ['........', '.......d', '.....dd.', '.rr.rrr.', 'rrrrrrk.', '.rr.rr..', '.d.d.d..', '........'],
  ['..ww....', '..www...', '...ww...', '.ykyky..', 'yykykyk.', '.ykyky..', '........', '........'],
  ['........', '........', '........', '.ykyky..', 'yykykyk.', '.ykyky..', '...ww...', '..www...'],
  ['........', '...oo...', 'o.oooo..', 'oollook.', 'ooooooo.', 'o.oooo..', '...o....', '........'],
  ['........', '...oo...', '..oooo..', 'oollook.', '.oooooo.', 'oooooo..', '....o...', '........'],
];

/** @param {HTMLCanvasElement} canvas @param {any} engine */
export function createScreen(canvas, engine) {
  /** @type {WebGL2RenderingContext} */
  let gl;
  let use = {};
  let lost = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const haze = createHaze();
  let hazy = false;

  function program(vertex, fragment) {
    const made = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`screen: ${gl.getProgramInfoLog(made)}`);
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(made, i);
      uniforms[name] = gl.getUniformLocation(made, name);
    }
    return { made, uniforms };
  }

  function texture(width, height, smooth, pixels = null) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    if (pixels) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, smooth ? gl.LINEAR : gl.NEAREST);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
    return made;
  }

  function start() {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('This browser has no WebGL 2, which the game draws with.');
    const sheet = new Uint8Array(48 * 8 * 4);
    SHEET.forEach((rows, n) => rows.forEach((row, y) => [...row].forEach((c, x) => PAINTS[c] && sheet.set([...PAINTS[c], 255], (y * 48 + n * 8 + x) * 4))));
    const lights = [0, 1].map(() => {
      const picture = texture(WIDTH / 2, HEIGHT / 2, true);
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
      return { picture, frame };
    });
    const points = gl.createBuffer();
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    gl.bufferData(gl.ARRAY_BUFFER, 256 * 16, gl.DYNAMIC_DRAW);
    const figures = program(FIGURES, FIGURE);
    const who = gl.getAttribLocation(figures.made, 'who');
    gl.enableVertexAttribArray(who);
    gl.vertexAttribPointer(who, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    use = { spread: program(FULL, SPREAD), show: program(FULL, SHOW), figures, cells: texture(WIDTH, HEIGHT, false), haze: texture(ACROSS, DOWN, true), sheet: texture(48, 8, false, sheet), lights, points, array, none: gl.createVertexArray() };
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    start();
    draw(0);
  });
  start();

  const set = (name, ...values) => {
    const at = use.now.uniforms[name];
    if (values.length === 2) gl.uniform2f(at, values[0], values[1]);
    else gl.uniform1f(at, values[0]);
  };
  const choose = (which) => {
    use.now = use[which];
    gl.useProgram(use.now.made);
  };
  const herd = new Float32Array(256 * 4);

  /** Draws the world as it is, or its heat. `ticks` moves the water and the legs. */
  function draw(ticks, heat = false) {
    if (lost) return;
    if (heat) engine.paintHeat();
    else engine.paint();
    hazy = haze.update(engine.pixels, performance.now());
    gl.disable(gl.BLEND);
    gl.bindVertexArray(use.none);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, use.cells);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, engine.pixels);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, use.haze);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ACROSS, DOWN, gl.RGBA, gl.UNSIGNED_BYTE, haze.texels);
    gl.activeTexture(gl.TEXTURE0);

    choose('spread');
    gl.viewport(0, 0, WIDTH / 2, HEIGHT / 2);
    for (const [n, x, y] of [[0, 1 / WIDTH, 0], [1, 0, 1 / HEIGHT]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, use.lights[n].frame);
      if (n) gl.bindTexture(gl.TEXTURE_2D, use.lights[0].picture);
      gl.uniform1i(use.now.uniforms.first, n ? 0 : 1);
      set('way', x * 2, y * 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    choose('show');
    gl.bindTexture(gl.TEXTURE_2D, use.cells);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, use.lights[1].picture);
    gl.uniform1i(use.now.uniforms.cells, 0);
    gl.uniform1i(use.now.uniforms.glow, 1);
    gl.uniform1i(use.now.uniforms.haze, 2);
    gl.uniform1i(use.now.uniforms.calm, calm.matches ? 1 : 0);
    set('time', ticks / 60);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const living = engine.herd();
    if (!living.length) return;
    living.forEach(({ x, y, k, data }, i) => {
      const step = ((ticks >> (k === NUMBER.bee ? 1 : 3)) + i) & 1;
      // Which way it looks: a bee's heading is a place in a square of nine, and the others keep one bit.
      const left = k === NUMBER.bee ? (data >> 4) % 3 === 0 : !(data & 8);
      herd.set([x, y, (k - NUMBER.ant) * 2 + step, left ? 1 : 0], i * 4);
    });
    choose('figures');
    gl.bindVertexArray(use.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, use.points);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, herd, 0, living.length * 4);
    gl.bindTexture(gl.TEXTURE_2D, use.sheet);
    gl.uniform1i(use.now.uniforms.sheet, 1);
    set('cell', canvas.width / WIDTH);
    set('size', WIDTH, HEIGHT);
    gl.drawArrays(gl.POINTS, 0, living.length);
  }

  return {
    draw,
    /** Whether a haze is still to clear: it needs more frames, though the world is still. */
    get hazy() { return hazy; },
    /** For another world, whose first picture is not a flash of the last one. */
    reset: haze.reset,
    /** Makes the canvas as many pixels as its box has, up to twice the CSS size. */
    fit() {
      const scale = Math.min(devicePixelRatio, 2);
      const [width, height] = [Math.round(canvas.clientWidth * scale), Math.round(canvas.clientHeight * scale)];
      if (width === canvas.width && height === canvas.height) return false;
      Object.assign(canvas, { width, height });
      return true;
    },
  };
}
