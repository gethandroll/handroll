// The colours of an evening, and the sky and the sea in them. A poster's sky: rings of flat colour round a low sun. All that
// is far off fades into the ring behind it, so every material asks `skyAt` for it.

// Seven rings, from the sun out, for the gold of the start and for dusk, with the sea's own two colours and the shade.
const LOOKS = [
  {
    gold: ['#fff6c4', '#ffdc4a', '#ffae2e', '#ff7f3f', '#ff5470', '#d63c92', '#7a35a8'],
    dusk: ['#ffe2a8', '#ff914f', '#ff4f63', '#dc3080', '#962c98', '#562794', '#2a1e70'],
    sea: ['#0a7f9e', '#22d3c0'],
  },
  {
    gold: ['#fffcd8', '#fff07a', '#bdf08c', '#62e0b4', '#20c4c8', '#1699d4', '#1b60c6'],
    dusk: ['#ffe5ae', '#ffa36e', '#ff6c88', '#c653b4', '#6c48c8', '#3b3bac', '#1e2b80'],
    sea: ['#0b57b8', '#25e0cf'],
  },
  {
    gold: ['#fff3cc', '#ffcf70', '#ff9474', '#ff6293', '#e844b2', '#9c42d4', '#4b42da'],
    dusk: ['#ffd8a6', '#ff7f6a', '#f04a8c', '#b53ab4', '#7135c0', '#432fae', '#221f7a'],
    sea: ['#3a35b8', '#3fd6e8'],
  },
  {
    gold: ['#ffffdc', '#fff46e', '#ffd433', '#ffae22', '#ff822d', '#f45830', '#c4305e'],
    dusk: ['#ffecb0', '#ffb13d', '#ff7038', '#e63e55', '#ad2c7e', '#692684', '#331e6a'],
    sea: ['#0a8a86', '#5df0b0'],
  },
  {
    gold: ['#ffeedd', '#ffbaa4', '#ff8cb4', '#cb70ea', '#8d60f2', '#5259ec', '#2b40c8'],
    dusk: ['#ffd9b8', '#ff8f86', '#e95aa8', '#9d49cc', '#5f3fc8', '#3634a8', '#1b2478'],
    sea: ['#2747c9', '#5ae3e6'],
  },
  {
    gold: ['#fff9cf', '#ffe56b', '#ffc04f', '#ff9a62', '#5cc9b0', '#1a9fb0', '#155b9c'],
    dusk: ['#ffe3a6', '#ff9c55', '#f5607a', '#8f58b4', '#3f5fb6', '#264594', '#172a6c'],
    sea: ['#0c6fa6', '#33e6b6'],
  },
];
const NIGHT = ['#cfe0ff', '#4a58c8', '#3541a8', '#28308c', '#1e2473', '#161a5c', '#101246'];

/** The GLSL every material shares: the rings, and how the distance takes a colour into them. */
export const SKY = `
uniform vec3 band[7];
uniform vec3 sunAt;
uniform float haze;
vec3 rings(vec3 d, float least) {
  float a = acos(clamp(dot(d, sunAt), -1.0, 1.0));
  float t = max(least, 6.0 * (1.0 - exp(-a * 1.75)));
  float i = floor(t);
  int k = int(i);
  return mix(band[k], band[min(k + 1, 6)], smoothstep(0.7, 1.0, t - i));
}
vec3 skyAt(vec3 d) { return rings(d, 0.0); }
// The brightest ring is left out of the haze: a sun must not be seen through a hill.
vec3 far(vec3 c, vec3 at) {
  vec3 to = at - cameraPosition;
  float d = length(to);
  float f = 1.0 - exp(-pow(d / haze, 2.0));
  return mix(c, rings(to / d, 1.7), f);
}`;

export function createLook(THREE, number) {
  const look = LOOKS[number % LOOKS.length];
  const colours = (list) => list.map((c) => new THREE.Color(c));
  const gold = colours(look.gold);
  const dusk = colours(look.dusk);
  const night = colours(NIGHT);
  const sea = colours(look.sea);
  const seaNight = colours(['#0b1250', '#1f5fa8']);
  const uniforms = {
    band: { value: gold.map((c) => c.clone()) },
    sunAt: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
    haze: { value: 1500 },
    time: { value: 0 },
    lit: { value: new THREE.Color() },
    shade: { value: new THREE.Color() },
    deep: { value: new THREE.Color() },
    shallow: { value: new THREE.Color() },
    dark: { value: 0 },
    detail: { value: 1 },
  };
  const warm = new THREE.Color('#fff1d6');
  const cool = new THREE.Color('#5b5cc0');
  const rose = new THREE.Color('#ffc2c8');
  const c = new THREE.Color();

  return {
    uniforms,
    /** Sets the evening: `sun` is the light left, 1 to 0, and `dark` how far into the night, 0 to 1. */
    set(sun, dark) {
      const late = 1 - sun;
      const k = late * late * (3 - 2 * late);
      for (let i = 0; i < 7; i++) uniforms.band.value[i].copy(gold[i]).lerp(dusk[i], k).lerp(night[i], dark);
      const high = (23 * sun - 10) * (Math.PI / 180);
      // It goes down whole. Later, once the sky is dark, the moon comes up beside where it was.
      const moon = Math.max(0, (dark - 0.6) / 0.4);
      const up = high + (0.4 - high) * moon * moon * (3 - 2 * moon);
      uniforms.sunAt.value.set(0.05 - Math.min(1, dark / 0.6) * 0.3, Math.sin(up), -Math.cos(up)).normalize();
      uniforms.dark.value = dark;
      uniforms.lit.value.copy(warm).lerp(rose, k * 0.8).lerp(c.set('#8ea4ee'), dark * 0.85);
      uniforms.shade.value.copy(uniforms.band.value[4]).lerp(uniforms.band.value[6], 0.45).lerp(cool, 0.25);
      uniforms.deep.value.copy(sea[0]).lerp(c.set(look.dusk[5]), k * 0.45).lerp(seaNight[0], dark * 0.85);
      uniforms.shallow.value.copy(sea[1]).lerp(c.set(look.dusk[3]), k * 0.18).lerp(seaNight[1], dark * 0.7);
    },
  };
}

/** The material of whatever is solid: flat faces in three tones, and any colour above 1 shines by itself. `shown` keeps it out of shade and dark, by a part. */
export function solid(THREE, look, { side = THREE.FrontSide, cloud = false, shown = 0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    side,
    defines: { SHOWN: shown.toFixed(2), ...(cloud && { CLOUD: '' }) },
    vertexShader: `
      attribute vec3 color;
      flat varying vec3 vColor;
      varying vec3 vAt;
      void main() {
        vColor = color;
        #ifdef USE_INSTANCING_COLOR
          // White parts of a thing take the colour of the one it is.
          vColor = color.r > 0.99 && color.g > 0.99 && color.b > 0.99 && color.r < 1.01 ? instanceColor : color;
        #endif
        vec4 at = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        at = modelMatrix * at;
        vAt = at.xyz;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      ${SKY}
      uniform vec3 lit;
      uniform vec3 shade;
      uniform float dark;
      flat varying vec3 vColor;
      varying vec3 vAt;
      void main() {
        vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
        vec3 c = vColor;
        #ifdef CLOUD
          // A cloud is lit from the sun's side in the colours of its rings.
          float l = n.y * 0.7 + dot(n, sunAt) * 0.45 + 0.15;
          vec3 under = mix(band[4], band[3], 0.5);
          vec3 top = mix(vec3(1.0, 0.97, 0.93), band[0], 0.35) * (1.0 - dark * 0.45);
          c *= mix(mix(under, vec3(1.0), 0.18), mix(mix(band[2], vec3(1.0), 0.45), top, smoothstep(0.42, 0.52, l)), smoothstep(0.02, 0.14, l));
        #else
        if (max(c.r, max(c.g, c.b)) <= 1.01) {
          float l = dot(n, normalize(vec3(-0.45, 0.78, 0.42)));
          float tone = 0.18 + 0.36 * smoothstep(0.1, 0.22, l) + 0.3 * smoothstep(0.5, 0.62, l) + 0.16 * smoothstep(0.8, 0.88, l);
          tone = mix(tone, 1.0, SHOWN);
          vec3 low = c * mix(shade, vec3(0.5, 0.45, 0.62), 0.45) * 1.05 + shade * 0.05;
          c = mix(low, c * lit, tone);
          // The sun behind the islands lights what leans to it.
          c += band[1] * 0.22 * smoothstep(0.25, 0.6, dot(n, sunAt)) * (1.0 - dark);
          c = mix(c, c * vec3(0.36, 0.42, 0.95) + vec3(0.02, 0.02, 0.1), dark * (0.85 - SHOWN));
        }
        #endif
        gl_FragColor = vec4(far(c, vAt), 1.0);
      }`,
  });
}

/** The dome of the sky, drawn behind everything, with the sun or the moon in it and stars at night. */
export function createSky(THREE, look) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(100, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: look.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        }`,
      fragmentShader: `
        ${SKY}
        uniform float dark;
        uniform float time;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyAt(d);
          float a = acos(clamp(dot(d, sunAt), -1.0, 1.0));
          float size = mix(0.085, 0.05, dark);
          c = mix(c, vec3(1.0, 0.99, 0.9), smoothstep(size + 0.003, size, a));
          c += band[1] * 0.35 * smoothstep(size * 2.1, size, a) * step(size, a) * 0.5;
          if (dark > 0.02 && d.y > 0.0) {
            vec2 p = vec2(atan(d.x, -d.z), d.y) * 38.0;
            vec2 k = floor(p);
            float r = fract(sin(dot(k, vec2(12.99, 78.23))) * 43758.5);
            float star = smoothstep(0.13, 0.03, length(fract(p) - 0.5 - (r - 0.5) * 0.6)) * step(0.72, r);
            c += star * dark * (0.55 + 0.45 * sin(time * 2.0 + r * 60.0));
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** The sea: the rings upside down in it, and the sun's road in dashes of light. It goes with the camera. */
export function createSea(THREE, look) {
  const geometry = new THREE.RingGeometry(1, 5200, 40, 7);
  // Rings that widen with the distance, so that near water is as fine as it needs to be.
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getY(i));
    const k = r < 2 ? 0 : (r / 5200) ** 2.2 / (r / 5200);
    p.setXY(i, p.getX(i) * k, p.getY(i) * k);
  }
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: look.uniforms,
      vertexShader: `
        varying vec3 vAt;
        void main() {
          vec4 at = modelMatrix * vec4(position, 1.0);
          vAt = at.xyz;
          gl_Position = projectionMatrix * viewMatrix * at;
        }`,
      fragmentShader: `
        ${SKY}
        uniform vec3 deep;
        uniform float time;
        uniform float dark;
        uniform float detail;
        varying vec3 vAt;
        float cell(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 9458.5); }
        void main() {
          vec3 to = vAt - cameraPosition;
          float d = length(to);
          vec3 v = to / d;
          vec2 p = vec2(mod(vAt.x, 4000.0), mod(vAt.z, 4000.0));
          float near = exp(-d / 420.0);
          vec3 n = vec3(0.0, 1.0, 0.0);
          if (detail > 0.5) {
            n.x = (sin(p.x * 0.11 + p.y * 0.07 + time * 1.1) + sin(p.x * 0.23 - p.y * 0.17 + time * 1.7)) * 0.035 * (0.3 + near);
            n.z = (sin(p.y * 0.19 + p.x * 0.05 + time * 1.4) + sin(p.y * 0.41 - p.x * 0.13 - time * 2.0)) * 0.05 * (0.3 + near);
            n = normalize(n);
          }
          vec3 r = reflect(v, n);
          r.y = abs(r.y) + 0.02;
          r = normalize(r);
          float f = pow(1.0 - max(dot(-v, n), 0.0), 3.0);
          vec3 c = mix(deep, skyAt(r), 0.12 + 0.62 * f);
          // Crests: long flat strokes, closer together far off as on a poster.
          vec2 q = vec2(p.x / 26.0 + sin(p.y * 0.05) * 0.4, p.y / 5.0 - time * 0.35);
          vec2 k = floor(q);
          float s = cell(k + 3.0);
          vec2 u = fract(q);
          float stroke = step(0.8, s) * smoothstep(0.0, 0.12, u.x) * smoothstep(1.0, 0.8, u.x) * smoothstep(0.0, 0.1, u.y) * smoothstep(0.42, 0.3, u.y);
          c += stroke * near * 0.13 * (1.0 - 0.5 * dark);
          // The road of the sun.
          // Bars across it, each as long as it likes, that slip towards the glider.
          vec2 side = normalize(to.xz);
          vec2 sunward = normalize(sunAt.xz);
          float off = abs(side.x * sunward.y - side.y * sunward.x) * step(0.0, dot(side, sunward));
          off += step(dot(side, sunward), 0.0);
          float row = p.y / 3.4 + time * 0.45;
          float n1 = cell(vec2(floor(row), 1.0));
          float n2 = cell(vec2(floor(row), 7.0));
          float bar = smoothstep(0.0, 0.004, 0.012 + 0.13 * n1 * n1 - off) * step(0.22, n2);
          bar *= 1.0 - smoothstep(0.0, 0.004, 0.02 * n2 - abs(off - 0.05 * n1 - 0.02));
          float inBar = smoothstep(0.5, 0.36, abs(fract(row) - 0.5));
          float still = smoothstep(220.0, 700.0, d);
          float road = mix(bar * inBar * 0.88, smoothstep(0.13, 0.0, off) * 0.62, still);
          c = mix(c, mix(band[0], band[1], 0.35), road * (1.0 - 0.35 * dark));
          gl_FragColor = vec4(far(c, vAt), 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -9;
  return mesh;
}

/** The light water over an island's foot, with a line of foam that comes and goes. */
export function shallows(THREE, look) {
  return new THREE.ShaderMaterial({
    uniforms: look.uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `
      attribute float depth;
      varying float vDepth;
      varying vec3 vAt;
      void main() {
        vDepth = depth;
        vec4 at = modelMatrix * vec4(position.x, 0.12, position.z, 1.0);
        vAt = at.xyz;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: `
      ${SKY}
      uniform vec3 shallow;
      uniform vec3 deep;
      uniform float time;
      varying float vDepth;
      varying vec3 vAt;
      void main() {
        float a = smoothstep(17.0, 1.5, vDepth);
        float ring = floor(a * 3.0 + 0.35) / 3.0;
        vec3 c = mix(deep, shallow, 0.35 + 0.65 * ring);
        float wave = 1.7 + sin(time * 0.8 + vAt.x * 0.03) * 0.8 + sin(vAt.z * 0.09 + vAt.x * 0.07) * 0.7;
        c = mix(c, vec3(1.0), 0.85 * smoothstep(wave, wave - 0.7, vDepth));
        gl_FragColor = vec4(far(c, vAt), max(smoothstep(0.02, 0.3, a) * 0.9, 0.0));
      }`,
  });
}
