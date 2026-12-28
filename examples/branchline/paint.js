// How the paper is lit: one material for the whole model, the water, the signs over the towns, and what falls from the sky.
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { COLS, D, ROWS, W, stream } from './land.js';

/** What every material shares: the clock, and how much of the snow, the autumn and the night there is. */
export const sky = { uTime: { value: 0 }, uSnow: { value: 0 }, uFall: { value: 0 }, uNight: { value: 0 }, uFlood: { value: 0 }, uView: { value: new THREE.Vector2(1, 1) } };

/**
 * Flat paper in the sun. `mark.x` is a window, which is lit at night, and `mark.y` how much of a thing takes its own
 * colour, `tint`. `fall` is that colour in autumn. `lamps` is how much of its own colour a thing keeps at night. Snow lies on what faces up: thick on the uplands, thin below.
 */
export function paper({ tint = false, fall = false, snow = 1, lamps = 0 } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sky);
    shader.vertexShader = `attribute vec2 mark;\nvarying float vGlow;\nvarying float vUp;\nvarying float vHigh;\nuniform float uFall;\n${tint ? 'attribute vec3 tint;\n' : ''}${fall ? 'attribute vec3 fall;\n' : ''}${shader.vertexShader}`
      .replace(
        '#include <color_vertex>',
        `vColor = vec4( color, 1.0 );
        ${tint ? `vec3 own = ${fall ? 'mix( tint, fall, uFall )' : 'tint'}; vColor.rgb = mix( color, color * own, mark.y );` : ''}
        vGlow = mark.x;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 lies = vec4( position, 1.0 ); vec3 faces = objectNormal;
        #ifdef USE_INSTANCING
        lies = instanceMatrix * lies; faces = mat3( instanceMatrix ) * faces;
        #endif
        vUp = normalize( mat3( modelMatrix ) * faces ).y; vHigh = ( modelMatrix * lies ).y;`,
      );
    shader.fragmentShader = `varying float vGlow;\nvarying float vUp;\nvarying float vHigh;\nuniform float uSnow;\nuniform float uNight;\n${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float lies = uSnow * ${snow.toFixed(2)} * smoothstep( 0.45, 0.8, vUp ) * ( vHigh > 0.8 ? 0.96 : vHigh > 0.3 ? 0.97 : 0.95 );
        // Deep snow is white. Thin snow is a clear pale blue, so that the plain never turns grey.
        diffuseColor.rgb = mix( diffuseColor.rgb, vHigh > 0.8 ? vec3( 0.93, 0.97, 1.0 ) : vHigh > 0.3 ? vec3( 0.52, 0.84, 1.0 ) : vec3( 0.30, 0.68, 1.0 ), lies );`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vGlow * uNight * vec3( 1.0, 0.62, 0.16 ) + diffuseColor.rgb * uNight * ${lamps.toFixed(2)};`);
  };
  m.customProgramCacheKey = () => `paper ${tint} ${fall} ${snow} ${lamps}`;
  return m;
}

/** Water that laps at every shore: rings of foam that move out from the land, read from the country's own ground. */
export function makeWater() {
  const data = new Uint8Array(COLS * ROWS);
  const map = new THREE.DataTexture(data, COLS, ROWS, THREE.RedFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.unpackAlignment = 1;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...sky, map: { value: map }, deep: { value: new THREE.Color() }, sea: { value: new THREE.Color() }, shoal: { value: new THREE.Color() } },
    vertexShader: `varying vec2 vAt; varying vec2 vUv2; uniform float uFlood;
      void main() {
        vec4 p = modelMatrix * vec4( position, 1.0 );
        p.y += uFlood * 0.27;
        vAt = p.xz;
        vUv2 = vec2( ( p.x / ${W.toFixed(1)} + 0.5 ) * ${((COLS - 1) / COLS).toFixed(5)} + ${(0.5 / COLS).toFixed(5)}, ( p.z / ${D.toFixed(1)} + 0.5 ) * ${((ROWS - 1) / ROWS).toFixed(5)} + ${(0.5 / ROWS).toFixed(5)} );
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `precision highp float; varying vec2 vAt; varying vec2 vUv2;
      uniform sampler2D map; uniform vec3 deep, sea, shoal; uniform float uTime, uNight, uSnow, uFlood;
      void main() {
        float f = texture2D( map, vUv2 ).r * 4.0 - 2.0;
        float shore = uFlood * 0.95 - f;
        float wob = 0.10 * sin( vAt.x * 1.7 + uTime * 0.7 ) + 0.10 * sin( vAt.y * 1.3 - uTime * 0.5 + vAt.x * 0.6 );
        float away = shore + wob;
        vec3 c = away < 0.42 ? shoal : away < 1.15 ? mix( shoal, sea, 0.72 ) : away < 1.75 ? sea : mix( sea, deep, 0.45 );
        // Three rings travel out from the shore and thin as they go.
        float ring = fract( away * 1.05 - uTime * 0.16 );
        float far = clamp( 1.0 - away / 1.7, 0.0, 1.0 );
        float broken = sin( vAt.x * 2.3 + vAt.y * 1.1 ) * sin( vAt.y * 2.0 - vAt.x * 0.8 + uTime * 0.25 );
        float foam = step( ring, 0.13 * far ) * step( -0.45, broken );
        foam = max( foam, step( shore, 0.13 + 0.05 * sin( uTime * 1.1 + vAt.x + vAt.y ) ) );
        // Glints on open water.
        float glint = sin( vAt.x * 3.1 + uTime * 0.9 ) * sin( vAt.y * 5.3 - uTime * 0.6 ) * sin( vAt.x * 1.3 - vAt.y * 0.9 );
        foam = max( foam, step( 0.86, glint ) * step( 1.2, away ) * 0.7 );
        c = mix( c, vec3( 1.0 ), foam * ( 0.92 - 0.45 * uNight ) );
        c = mix( c, deep, uSnow * 0.45 ); // dark water between white banks
        c *= mix( vec3( 1.0 ), vec3( 0.34, 0.40, 0.78 ), uNight );
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), material);
  mesh.position.y = -0.07;
  return {
    mesh,
    set(land, papers) {
      for (let i = 0; i < data.length; i++) data[i] = Math.round((Math.max(-2, Math.min(2, land.ground[i])) + 2) * 63.75);
      map.needsUpdate = true;
      for (const name of ['deep', 'sea', 'shoal']) material.uniforms[name].value.set(papers[name]);
    },
  };
}

/** Signs that face the player and keep their size: pins over towns, the people who wait, and marks of trouble. */
export function makeSigns(sheet, most = 900) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (name, n) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(most * n), n);
    a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  };
  const at = attr('at', 3);
  const box = attr('box', 3); // offset x and y, and size, in CSS pixels
  const face = attr('face', 3);
  const edge = attr('edge', 3);
  const what = attr('what', 3); // the sign, the mode (0 plain, 1 a pin, 2 a tile), and how full a pin's ring is
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.NoColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { map: { value: map }, uView: sky.uView, uTime: sky.uTime },
    vertexShader: `attribute vec3 at, box, face, edge, what; varying vec2 vP; varying vec3 vFace, vEdge, vWhat; uniform vec2 uView;
      void main() {
        vP = position.xy; vFace = face; vEdge = edge; vWhat = what;
        gl_Position = projectionMatrix * viewMatrix * vec4( at, 1.0 );
        gl_Position.xy += ( position.xy * box.z + box.xy ) * 2.0 / uView * gl_Position.w;
      }`,
    fragmentShader: `precision highp float; varying vec2 vP; varying vec3 vFace, vEdge, vWhat; uniform sampler2D map; uniform float uTime;
      vec4 glyph( vec2 p ) { return texture2D( map, vec2( ( vWhat.x + clamp( p.x + 0.5, 0.01, 0.99 ) ) / 8.0, clamp( p.y + 0.5, 0.0, 1.0 ) ) ); }
      void main() {
        if ( vWhat.y > 1.5 ) {
          // One of the people who wait: a white sign on a dark tile, which tiles beside it join into a strip.
          vec4 t = glyph( vP * 1.12 );
          gl_FragColor = vec4( mix( vEdge, vFace, t.g ), 1.0 );
        } else if ( vWhat.y < 0.5 ) {
          vec4 t = glyph( vP );
          if ( t.a < 0.05 ) discard;
          gl_FragColor = vec4( mix( vEdge, vFace, t.g ), t.a );
        } else {
          float r = length( vP ) * 2.0;
          float soft = fwidth( r );
          float turn = atan( vP.x, vP.y ) / 6.28318; turn = turn < 0.0 ? turn + 1.0 : turn;
          vec3 c = vFace;
          vec2 q = vP * 1.62;
          vec4 t = abs( q.x ) < 0.5 && abs( q.y ) < 0.5 ? glyph( q ) : vec4( 0.0 );
          c = mix( c, vEdge, t.g );
          float band = smoothstep( 0.70 - soft, 0.70, r );
          vec3 hot = vec3( 1.0, 0.09, 0.12 );
          c = mix( c, turn < vWhat.z ? hot : vEdge, band * ( vWhat.z > 0.0 ? 1.0 : smoothstep( 0.86 - soft, 0.86, r ) ) );
          gl_FragColor = vec4( c, 1.0 - smoothstep( 1.0 - soft * 1.5, 1.0, r ) );
        }
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  let n = 0;
  const colours = new Map();
  const rgb = (hex) => {
    if (!colours.has(hex)) colours.set(hex, new THREE.Color(hex));
    return colours.get(hex);
  };
  return {
    mesh,
    begin: () => (n = 0),
    put(x, y, z, dx, dy, size, sign, mode, full, faceHex, edgeHex) {
      if (n >= most) return;
      const f = rgb(faceHex);
      const e = rgb(edgeHex);
      at.setXYZ(n, x, y, z);
      box.setXYZ(n, dx, dy, size);
      face.setXYZ(n, f.r, f.g, f.b);
      edge.setXYZ(n, e.r, e.g, e.b);
      what.setXYZ(n, sign, mode, full);
      n++;
    },
    end() {
      g.instanceCount = n;
      for (const a of [at, box, face, edge, what]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = true;
      }
    },
  };
}

/** Rain or snow over the whole country, moved by the graphics chip alone. */
export function makeFalling(most = 420) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(most * 4);
  const r = stream(5);
  for (let i = 0; i < seeds.length; i++) seeds[i] = r();
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  const uniforms = { uTime: sky.uTime, uView: sky.uView, rain: { value: 0 }, much: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `attribute vec4 seed; varying vec2 vP; varying float vA; uniform float uTime, rain, much; uniform vec2 uView;
      void main() {
        vP = position.xy;
        float fall = mix( 1.3, 13.0, rain );
        float high = 9.0;
        float y = high - mod( seed.y * high + uTime * fall * ( 0.8 + 0.4 * seed.w ), high );
        vec3 p = vec3( ( seed.x - 0.5 ) * ${W.toFixed(1)}, y, ( seed.z - 0.5 ) * ${D.toFixed(1)} );
        p.x += mix( sin( uTime * 0.8 + seed.w * 40.0 ) * 0.7, y * 0.12, rain );
        vA = seed.w < much ? 1.0 : 0.0;
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
        vec2 size = mix( vec2( 2.6 + 2.6 * seed.w ), vec2( 1.8, 20.0 ), rain ) * vA;
        gl_Position.xy += position.xy * size * 2.0 / uView * gl_Position.w;
      }`,
    fragmentShader: `precision highp float; varying vec2 vP; varying float vA; uniform float rain;
      void main() {
        if ( vA < 0.5 || ( rain < 0.5 && length( vP ) > 0.5 ) ) discard;
        gl_FragColor = vec4( 1.0, 1.0, 1.0, mix( 0.95, 0.55, rain ) );
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  g.instanceCount = most;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  return {
    mesh,
    set(much, rain) {
      mesh.visible = much > 0.01;
      uniforms.much.value = much;
      uniforms.rain.value = rain ? 1 : 0;
    },
  };
}
