// The night on the graphics card, in three passes. First the light: a small picture that starts as the night's own colour,
// takes the lantern's glow, then the shadow of everything that stands in it, then every other light. Then the ground, and
// then all pictures in one go from one sheet, each lit by what the light holds at its feet. WebGL 2, no library.

/** Numbers to a picture, to a light, and the most of each in a frame. */
const PICTURE = 16;
const LAMP = 9;
export const MOST = 6000;
const LAMPS = 3200;
/** Pixels of the light's picture to one of the screen's own CSS pixels. */
const COARSE = 0.5;

const LIT = /* glsl */ `
uniform sampler2D light;
vec3 lit(vec2 at) { return texture(light, at).rgb * 2.0; }`;

const SHADERS = {
  // x, y, r or length, spread, what (0 a glow, up to 0.45 the more it takes the dark away, 1 a shadow, 2 a beam), and a colour.
  lamp: [
    `#version 300 es
    layout(location=0) in vec2 corner; layout(location=1) in vec4 place; layout(location=2) in float what; layout(location=3) in vec4 colour;
    uniform vec2 half_; out vec2 uv; out vec4 tint; flat out float kind;
    void main() {
      vec2 p; uv = corner; tint = colour; kind = what;
      if (what < 0.5) p = place.xy + corner * place.z;
      else {
        float along = corner.y * 0.5 + 0.5;
        vec2 way = what < 1.5 ? normalize(place.xy + vec2(0.0001)) : vec2(cos(place.w), sin(place.w));
        float wide = what < 1.5 ? place.w * (1.0 + along * place.z / max(30.0, length(place.xy))) : mix(4.0, place.z * 0.34, along);
        p = place.xy + way * along * place.z + vec2(-way.y, way.x) * corner.x * wide;
      }
      gl_Position = vec4(p / half_ * vec2(1.0, -1.0), 0.0, 1.0);
    }`,
    `#version 300 es
    precision mediump float; in vec2 uv; in vec4 tint; flat in float kind; out vec4 o;
    void main() {
      float a;
      if (kind < 0.5) { float d = clamp(1.0 - length(uv), 0.0, 1.0); a = d * d * (3.0 - 2.0 * d); o = vec4(tint.rgb * a * tint.a * 0.5, a * kind * 2.0); }
      else if (kind < 1.5) { float t = uv.y * 0.5 + 0.5; a = (1.0 - smoothstep(0.55, 1.0, abs(uv.x))) * (1.0 - t * t) * tint.a; o = vec4(tint.rgb * 0.5 * a, a); }
      else { float t = uv.y * 0.5 + 0.5; a = (1.0 - smoothstep(0.3, 1.0, abs(uv.x))) * (1.0 - t * t * t); o = vec4(tint.rgb * a * tint.a * 0.5, 0.0); }
    }`,
  ],
  ground: [
    `#version 300 es
    layout(location=0) in vec2 corner; uniform vec2 half_; uniform vec2 eye; out highp vec2 at; out vec2 screen;
    void main() { at = eye + corner * half_ * vec2(1.0, -1.0); screen = corner * 0.5 + 0.5; gl_Position = vec4(corner, 0.0, 1.0); }`,
    `#version 300 es
    precision highp float; in highp vec2 at; in vec2 screen; uniform sampler2D tile; uniform float dawn; out vec4 o;${LIT}
    void main() {
      vec3 c = texture(tile, at / 512.0).rgb;
      // Broad patches of another colour, so that the ground is not the same everywhere you walk.
      float patch_ = smoothstep(-0.4, 0.9, sin(at.x * 0.0041 + 1.7 * sin(at.y * 0.0023)) * cos(at.y * 0.0047 + 1.3 * sin(at.x * 0.0019)));
      c = mix(c, vec3(c.g * 0.72, c.r * 0.55 + c.b * 0.34, c.g * 0.98), patch_ * 0.5);
      // At dawn the meadow turns to rose.
      c = mix(c, vec3(c.g * 1.72, c.g * 0.74 + c.r * 0.3, c.b * 1.05), dawn);
      vec3 l = lit(screen);
      // Fire gilds what it falls on, whatever colour that is.
      o = vec4(c * l + max(0.0, l.r - l.b * 0.55) * vec3(0.42, 0.18, 0.0) * (1.0 - dawn), 1.0);
    }`,
  ],
  // What is about to be struck: hatched, white at the edge, filling up as the blow comes near. It is told by its pattern.
  zone: [
    `#version 300 es
    layout(location=0) in vec2 corner; uniform vec2 half_; out highp vec2 at;
    void main() { at = corner * half_ * vec2(1.0, -1.0); gl_Position = vec4(corner, 0.0, 1.0); }`,
    `#version 300 es
    precision highp float; in highp vec2 at; out vec4 o;
    uniform vec2 mid; uniform vec4 form; uniform float what, part, done, clock; uniform vec4 gaps; uniform vec3 stones[12]; uniform vec2 eye;
    float hatch(float w) { vec2 q = at + eye; return smoothstep(0.42, 0.5, abs(fract((q.x + q.y) / w + clock) - 0.5) * 2.0); }
    void main() {
      vec2 d = at - mid; float inside, line, fill;
      if (what < 0.5) { float r = length(d); inside = step(r, form.x); line = 1.0 - smoothstep(1.5, 3.0, abs(r - form.x + 2.0)); fill = step(r, form.x * part); }
      else if (what < 1.5) {
        vec2 u = vec2(cos(form.x), sin(form.x)); float l = dot(d, u); float w = dot(d, vec2(-u.y, u.x));
        inside = step(0.0, l) * step(l, form.y) * step(abs(w), form.z); line = inside * (1.0 - smoothstep(1.5, 3.0, form.z - abs(w))); fill = step(l, form.y * part);
      } else if (what < 2.5) {
        // All that is not in the shade of a stone.
        float far = length(d); vec2 u = d / max(far, 1.0); float off = 999.0;
        for (int i = 0; i < 12; i++) {
          if (stones[i].z <= 0.0) continue;
          vec2 s = stones[i].xy - mid; float along = dot(s, u);
          if (along > 0.0 && along < far) off = min(off, (abs(s.x * u.y - s.y * u.x) - stones[i].z) * far / along);
        }
        inside = step(0.0, off); line = 1.0 - smoothstep(1.0, 2.6, abs(off)); fill = step(far, 900.0 * part);
      } else {
        // A wave with gaps in it.
        float r = length(d); float a = atan(d.y, d.x);
        float g1 = abs(atan(sin(a - gaps.x), cos(a - gaps.x))), g2 = abs(atan(sin(a - gaps.y), cos(a - gaps.y)));
        float open = step(min(g1, g2), gaps.z); float w = abs(r - form.x);
        vec3 c = mix(vec3(1.0, 0.1, 0.3), vec3(1.0), 1.0 - smoothstep(2.5, 4.5, w));
        float a1 = (1.0 - open) * (1.0 - smoothstep(9.0, 11.0, w)) * step(0.0, form.x);
        float a2 = open * (1.0 - smoothstep(5.0, 7.0, w)) * hatch(22.0) * step(0.0, form.x);
        o = vec4(c * a1 + vec3(0.78, 1.0, 0.1) * a2, max(a1, a2)); return;
      }
      float stripe = hatch(15.0);
      float a = inside * mix(0.26 + 0.44 * stripe, 0.55 + 0.35 * stripe, fill) * (1.0 - done);
      vec3 c = mix(vec3(0.5, 0.0, 0.28), vec3(1.0, 0.12, 0.3), stripe);
      c = mix(c, vec3(1.0), done * inside); a = max(a, done * inside * 0.6);
      a = max(a, line); c = mix(c, vec3(1.0), line);
      o = vec4(c * a, a);
    }`,
  ],
  // x, y, w, h | turn, foot, glow, add | u, v, uw, vh | r, g, b, a
  picture: [
    `#version 300 es
    layout(location=0) in vec2 corner; layout(location=1) in vec4 box; layout(location=2) in vec4 how; layout(location=3) in vec4 cut; layout(location=4) in vec4 colour;
    uniform vec2 half_; out vec2 uv; out vec4 tint; out vec3 shine; flat out vec2 glow;${LIT}
    void main() {
      vec2 p = corner * box.zw * 0.5; float c = cos(how.x), s = sin(how.x);
      p = box.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
      // Lit where it stands, a step towards the lantern, clear of its own shadow.
      vec2 foot = box.xy + vec2(0.0, how.y); foot -= normalize(foot + 0.001) * min(16.0, length(foot));
      shine = lit(foot / half_ * vec2(0.5, -0.5) + 0.5);
      uv = cut.xy + (corner * 0.5 + 0.5) * cut.zw; tint = colour; glow = how.zw;
      gl_Position = vec4(p / half_ * vec2(1.0, -1.0), 0.0, 1.0);
    }`,
    `#version 300 es
    precision mediump float; in vec2 uv; in vec4 tint; in vec3 shine; flat in vec2 glow; uniform sampler2D sheet; out vec4 o;
    void main() {
      vec4 t = texture(sheet, uv); if (t.a < 0.004) discard;
      vec3 c = t.rgb * tint.rgb;
      float own = max(smoothstep(0.93, 0.955, min(t.r, t.g) / t.a), min(glow.x, 1.0));
      c *= mix(shine * 1.05 + 0.2, vec3(1.0), own);
      c = mix(c, vec3(t.a), clamp(glow.x - 1.0, 0.0, 1.0));
      o = vec4(c * tint.a, t.a * tint.a * (1.0 - glow.y));
    }`,
  ],
};

export function createGL(canvas, { sheet, ground }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const pictures = new Float32Array(MOST * PICTURE);
  const lamps = new Float32Array(LAMPS * LAMP);
  const stones = new Float32Array(36);
  let [nPictures, nLamps, w, h, lw, lh] = [0, 0, 1, 1, 1, 1];
  let programs, tiles, sheets, light, target, vaos;

  const compile = ([vertex, fragment]) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source.trim());
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    const at = new Proxy({}, { get: (kept, name) => (kept[name] ??= gl.getUniformLocation(program, name)) });
    return { program, at };
  };
  const texture = (source, repeat) => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return made;
  };
  /** A square's corners, and beside them the numbers of each picture or light. */
  const layout = (stride, parts, corners) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let from = 0;
    parts.forEach((size, i) => {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, size, gl.FLOAT, false, stride * 4, from * 4);
      gl.vertexAttribDivisor(i + 1, 1);
      from += size;
    });
    return { vao, buffer };
  };

  function make() {
    programs = Object.fromEntries(Object.entries(SHADERS).map(([name, sources]) => [name, compile(sources)]));
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    vaos = { picture: layout(PICTURE, [4, 4, 4, 4], corners), lamp: layout(LAMP, [4, 1, 4], corners) };
    sheets = texture(sheet, false);
    tiles = texture(ground, true);
    light = gl.createTexture();
    target = gl.createFramebuffer();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    size();
  }
  function size() {
    gl.bindTexture(gl.TEXTURE_2D, light);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, lw, lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, light, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  make();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', make);

  const use = (name, half) => {
    const { program, at } = programs[name];
    gl.useProgram(program);
    gl.uniform2f(at.half_, half[0], half[1]);
    return at;
  };
  const bind = (unit, what) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, what);
  };
  const send = ({ vao, buffer }, numbers, n) => {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.DYNAMIC_DRAW, 0, n);
  };

  return {
    /** The canvas is `cw` by `ch` CSS pixels, drawn at `scale` pixels to each. */
    resize(cw, ch, scale) {
      [w, h] = [Math.round(cw * scale), Math.round(ch * scale)];
      canvas.width = w;
      canvas.height = h;
      [lw, lh] = [Math.max(8, Math.round(cw * COARSE)), Math.max(8, Math.round(ch * COARSE))];
      if (!gl.isContextLost()) size();
    },
    clear() {
      nPictures = 0;
      nLamps = 0;
    },
    /** A picture with its middle at `x`, `y`, from the eye. `glow` 1 needs no light, 2 is all white; `add` 1 adds to what is behind. */
    picture(cell, x, y, width, height, turn = 0, foot = 0, glow = 0, add = 0, r = 1, g = 1, b = 1, a = 1, flip = false) {
      if (nPictures >= MOST) return;
      const o = nPictures++ * PICTURE;
      const p = pictures;
      p[o] = x;
      p[o + 1] = y;
      p[o + 2] = width;
      p[o + 3] = height;
      p[o + 4] = turn;
      p[o + 5] = foot;
      p[o + 6] = glow;
      p[o + 7] = add;
      p[o + 8] = (flip ? cell.x + cell.w : cell.x) / sheet.width;
      p[o + 9] = cell.y / sheet.height;
      p[o + 10] = (flip ? -cell.w : cell.w) / sheet.width;
      p[o + 11] = cell.h / sheet.height;
      p[o + 12] = r;
      p[o + 13] = g;
      p[o + 14] = b;
      p[o + 15] = a;
    },
    /** A light (`what` 0: a glow of radius `r`, up to 0.45 when it takes the dark's own colour away; 2: a beam `r` long, turned `spread`), or a shadow (1: `r` long, `spread` wide at its foot). */
    lamp(what, x, y, r, spread, red, green, blue, a) {
      if (nLamps >= LAMPS) return;
      const o = nLamps++ * LAMP;
      lamps[o] = x;
      lamps[o + 1] = y;
      lamps[o + 2] = r;
      lamps[o + 3] = spread;
      lamps[o + 4] = what;
      lamps[o + 5] = red;
      lamps[o + 6] = green;
      lamps[o + 7] = blue;
      lamps[o + 8] = a;
    },
    /**
     * Draws the frame. `half` is half the screen in units, `eye` what it is centred on, `night` the colour of the dark,
     * `dawn` how far the day has come, 0 to 1, and `zones` the places about to be struck.
     */
    draw({ half, eye, night, dawn, zones, clock }) {
      if (gl.isContextLost()) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, lw, lh);
      gl.clearColor(night[0] / 2, night[1] / 2, night[2] / 2, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      use('lamp', half);
      send(vaos.lamp, lamps, nLamps * LAMP);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nLamps);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      bind(0, light);
      let at = use('ground', half);
      bind(1, tiles);
      gl.uniform1i(at.light, 0);
      gl.uniform1i(at.tile, 1);
      gl.uniform2f(at.eye, eye[0], eye[1]);
      gl.uniform1f(at.dawn, dawn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (zones.length) {
        at = use('zone', half);
        gl.uniform1f(at.clock, clock);
        gl.uniform2f(at.eye, eye[0] % 1500, eye[1] % 1500);
        for (const z of zones) {
          gl.uniform1f(at.what, z.what);
          gl.uniform2f(at.mid, z.x, z.y);
          gl.uniform4f(at.form, z.a ?? 0, z.b ?? 0, z.c ?? 0, 0);
          gl.uniform1f(at.part, z.part ?? 0);
          gl.uniform1f(at.done, z.done ?? 0);
          if (z.gaps) gl.uniform4f(at.gaps, z.gaps[0], z.gaps[1], z.half, 0);
          if (z.stones) {
            stones.fill(0);
            z.stones.slice(0, 12).forEach((s, i) => stones.set(s, i * 3));
            gl.uniform3fv(at.stones, stones);
          }
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }

      at = use('picture', half);
      bind(1, sheets);
      gl.uniform1i(at.light, 0);
      gl.uniform1i(at.sheet, 1);
      send(vaos.picture, pictures, nPictures * PICTURE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nPictures);
    },
    get count() {
      return nPictures;
    },
    /** Waits until the card has drawn, for measuring. */
    finish: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)),
  };
}
