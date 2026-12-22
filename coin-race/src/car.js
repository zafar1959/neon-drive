import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bent, canvasTexture, glowTexture } from './materials.js';
import { drawLogo } from './logo.js';

// ── Кузов строится «лофтом»: набор поперечных сечений вдоль длины машины ──
// Ось z: перед = −, зад = +. Метры.

const SEDAN = {
  z:   [-2.36, -2.26, -2.0, -1.45, -0.8, 0, 0.8, 1.42, 1.9, 2.2, 2.34],
  w:   [0.70, 0.80, 0.89, 0.945, 0.925, 0.915, 0.93, 0.965, 0.955, 0.925, 0.89],
  b:   [0.27, 0.22, 0.19, 0.18, 0.18, 0.18, 0.18, 0.19, 0.23, 0.29, 0.35],
  s:   [0.58, 0.66, 0.74, 0.83, 0.88, 0.90, 0.93, 0.965, 0.975, 0.965, 0.93],
  t:   [0.60, 0.71, 0.81, 0.91, 0.96, 0.98, 1.0, 1.02, 1.035, 1.05, 1.03],
  gz:  [-1.12, -0.75, -0.3, 0.15, 0.6, 1.05, 1.5, 1.86],
  gh:  [0.93, 1.15, 1.355, 1.42, 1.405, 1.31, 1.14, 1.0],
  gb:  [0.78, 0.82, 0.83, 0.83, 0.825, 0.80, 0.76, 0.70],
  gr:  [0.62, 0.61, 0.60, 0.60, 0.595, 0.58, 0.56, 0.54],
  y0: 0.88, wheels: [-1.42, 1.42], r: 0.35, arch: 0.41, cpillar: 1.12,
};
const SUV = {
  z:   [-2.3, -2.22, -2.0, -1.4, -0.8, 0, 0.8, 1.4, 1.9, 2.2, 2.3],
  w:   [0.76, 0.85, 0.93, 0.97, 0.955, 0.95, 0.955, 0.98, 0.97, 0.95, 0.92],
  b:   [0.34, 0.30, 0.27, 0.26, 0.26, 0.26, 0.26, 0.27, 0.30, 0.34, 0.40],
  s:   [0.82, 0.90, 0.96, 1.02, 1.05, 1.06, 1.07, 1.09, 1.10, 1.09, 1.06],
  t:   [0.86, 0.96, 1.04, 1.11, 1.14, 1.15, 1.15, 1.16, 1.16, 1.15, 1.12],
  gz:  [-1.1, -0.8, -0.4, 0.1, 0.8, 1.5, 1.95, 2.2],
  gh:  [1.08, 1.32, 1.6, 1.70, 1.71, 1.66, 1.52, 1.10],
  gb:  [0.82, 0.86, 0.87, 0.87, 0.87, 0.85, 0.83, 0.80],
  gr:  [0.66, 0.67, 0.67, 0.67, 0.67, 0.66, 0.65, 0.64],
  y0: 1.03, wheels: [-1.4, 1.4], r: 0.39, arch: 0.45, cpillar: 1.45,
};

// Купе главного героя: трёхобъёмный силуэт, короткие свесы, раздутые арки
const COUPE = {
  z:   [-2.24, -2.14, -1.9, -1.43, -0.86, 0, 0.7, 1.30, 1.78, 2.1, 2.22],
  w:   [0.77, 0.85, 0.915, 0.975, 0.885, 0.875, 0.895, 0.995, 0.965, 0.91, 0.88],
  b:   [0.17, 0.15, 0.14, 0.14, 0.15, 0.15, 0.15, 0.15, 0.19, 0.24, 0.27],
  s:   [0.70, 0.75, 0.80, 0.865, 0.875, 0.885, 0.90, 0.95, 0.96, 0.955, 0.94],
  t:   [0.74, 0.81, 0.865, 0.915, 0.945, 0.95, 0.955, 0.98, 1.0, 1.015, 1.0],
  gz:  [-0.95, -0.6, -0.2, 0.12, 0.5, 0.88, 1.22, 1.56],
  gh:  [0.92, 1.12, 1.305, 1.36, 1.365, 1.315, 1.165, 0.99],
  gb:  [0.74, 0.79, 0.80, 0.80, 0.80, 0.785, 0.755, 0.72],
  gr:  [0.61, 0.605, 0.595, 0.59, 0.585, 0.575, 0.565, 0.55],
  y0: 0.87, wheels: [-1.43, 1.30], r: 0.345, arch: 0.40, cpillar: 0.86,
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function curve(xs, ys) {            // монотонная кубика, без волн на кузове
  const n = xs.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = Math.min(1, Math.max(0, (x - xs[i]) / h)), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// скругление бамперов в плане
function wrap(x, z) {
  const k = Math.pow(Math.min(1.1, Math.abs(x) / 0.95), 3.2);
  if (z > 0) return z - 0.30 * k * smooth(1.55, 2.36, z);
  return z + 0.55 * k * smooth(-1.5, -2.36, z);
}

function loft(stations, section, nv, close) {
  const pos = [], auv = [], idx = [];
  const cols = nv * 2 + 1;
  const ring = (z, inset) => {
    const pts = section(z).getSpacedPoints(nv);
    const cy = (pts[0].y + pts[nv].y) / 2;
    for (let j = 0; j < cols; j++) {
      const m = j <= nv ? j : 2 * nv - j, sgn = j <= nv ? 1 : -1;
      const x = pts[m].x * inset * sgn, y = cy + (pts[m].y - cy) * inset;
      pos.push(x, y, wrap(x, z)); auv.push(z, m / nv);
    }
  };
  const zs = stations.map((z) => [z, 1]);
  if (close) {
    const a = stations[0], b = stations[stations.length - 1];
    zs.unshift([a - 0.055, 0.0], [a - 0.055, 0.5], [a - 0.05, 0.9], [a - 0.03, 0.97]);
    zs.push([b + 0.03, 0.975], [b + 0.05, 0.93], [b + 0.055, 0.5], [b + 0.055, 0.0]);
  }
  for (const [z, inset] of zs) {
    if (z < stations[0] || z > stations[stations.length - 1]) {
      const zc = Math.min(Math.max(z, stations[0]), stations[stations.length - 1]);
      const from = pos.length; ring(zc, inset);
      for (let k = from; k < pos.length; k += 3) pos[k + 2] += z - zc;
    } else ring(z, inset);
  }
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < cols - 1; j++) {
    const a = i * cols + j, b = a + cols;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('auv', new THREE.Float32BufferAttribute(auv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function shell(P, nu, nv) {
  const f = {}; for (const k of ['w', 'b', 's', 't']) f[k] = curve(P.z, P[k]);
  for (const k of ['gh', 'gb', 'gr']) f[k] = curve(P.gz, P[k]);
  const V = (x, y) => new THREE.Vector2(x, y);
  const body = (z) => {
    const w = f.w(z), b = f.b(z), s = f.s(z), t = f.t(z), h = s - b;
    return new THREE.SplineCurve([
      V(w * 0.86, b), V(w * 0.955, b + 0.05), V(w * 0.975, b + h * 0.3), V(w * 0.972, b + h * 0.52),
      V(w * 1.0, b + h * 0.76), V(w * 0.985, s - 0.05), V(w * 0.93, s + 0.0), V(w * 0.72, s + (t - s) * 0.55),
      V(w * 0.36, t - (t - s) * 0.08), V(0, t),
    ]);
  };
  const cabin = (z) => {
    const h = f.gh(z), wb = f.gb(z), wr = f.gr(z), y0 = Math.min(P.y0, h - 0.04), k = h - y0;
    return new THREE.SplineCurve([
      V(wb, y0), V(wb + (wr - wb) * 0.42, y0 + k * 0.45), V(wr + 0.02, y0 + k * 0.82),
      V(wr * 0.93, y0 + k * 0.935), V(wr * 0.6, y0 + k * 0.985), V(0, h),
    ]);
  };
  const lin = (a, n) => Array.from({ length: n + 1 }, (_, i) => a[0] + (a[a.length - 1] - a[0]) * i / n);
  return { body: loft(lin(P.z, nu), body, nv, true), cabin: loft(lin(P.gz, nu), cabin, nv, false), f };
}

// лента по контуру бампера: стоп-сигнал, решётка, молдинги
function strip(x0, x1, y, h, z, out, n = 40, taper = 0) {
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, e = Math.abs(t * 2 - 1);
    const hh = h * (1 - taper * e * e), s = Math.sign(z);
    const zz = wrap(x, z) + s * out;
    pos.push(x, y - hh / 2, zz - s * out * 1.4, x, y - hh / 2 + hh * 0.12, zz, x, y + hh / 2 - hh * 0.12, zz, x, y + hh / 2, zz - s * out * 1.4);
    uv.push(t, 0, t, 0.12, t, 0.88, t, 1);
    if (i < n) for (let j = 0; j < 3; j++) {
      const a = i * 4 + j, b = a + 4;
      if (s > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function wheelGeometries(r) {
  const tire = new THREE.LatheGeometry([
    [r * 0.72, -0.12], [r * 0.93, -0.125], [r * 0.985, -0.1], [r, -0.07], [r, 0.07], [r * 0.985, 0.1], [r * 0.93, 0.125], [r * 0.72, 0.12],
  ].map((p) => new THREE.Vector2(...p)), 40).rotateZ(Math.PI / 2);
  const parts = [new THREE.LatheGeometry([
    [r * 0.62, 0.02], [r * 0.7, 0.085], [r * 0.74, 0.118], [r * 0.755, 0.11],
  ].map((p) => new THREE.Vector2(...p)), 40).rotateZ(-Math.PI / 2)];
  for (let i = 0; i < 5; i++) for (const o of [-0.16, 0.16]) {
    const sp = new THREE.BoxGeometry(0.035, r * 0.66, 0.036).translate(0.085, r * 0.38, 0);
    const p = sp.attributes.position;
    for (let k = 0; k < p.count; k++) if (p.getY(k) < r * 0.3) p.setX(k, p.getX(k) - 0.03);
    sp.rotateX(i * Math.PI * 0.4 + o); parts.push(sp);
  }
  parts.push(new THREE.CylinderGeometry(r * 0.17, r * 0.2, 0.05, 20).rotateZ(-Math.PI / 2).translate(0.07, 0, 0));
  const rim = mergeGeometries(parts.map((g) => { g = g.toNonIndexed(); return g; }));
  const disc = new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.02, 28).rotateZ(Math.PI / 2);
  return { tire, rim, disc };
}

const PAINT_FRAG = /* glsl */`
  float tri(float x){ return abs(fract(x) - .5) * 2.; }
  // собственная ливрея: рваные синие клинья по бортам и сдвоенные полосы сверху
  vec3 livery(vec3 base, vec3 p){
    float ax = abs(p.x), sl = p.z - (p.y - .5) * 1.5;
    float side = .40 + .11 * (p.z + 1.4) + .20 * pow(tri(sl * .62 + .1), 1.6) - .10 * tri(sl * 1.7);
    float a = side - p.y;
    float w = .10 + .13 * pow(tri(p.z * .55 + ax * .35), 1.4);
    float b = w - abs(ax - .34 - .05 * sin(p.z * 1.7));
    float top = smoothstep(.62, .60, ax) * step(.72, p.y);
    float d = mix(a, b, top), f = fwidth(d) + 1e-4;
    vec3 c = mix(base, vec3(.055, .30, .80), smoothstep(-f, f, d));
    return mix(c, vec3(.006, .035, .27), smoothstep(-f, f, d - .022));
  }
  float aa(float e, float x){ float w = fwidth(x) + 1e-4; return smoothstep(e - w, e + w, x); }
`;

const SILVER = 0xaeb4bb;

export function createHeroCar() {
  const P = COUPE, car = new THREE.Group(), bodyG = new THREE.Group();
  car.add(bodyG);
  const { body, cabin } = shell(P, 96, 30);
  const decal = canvasTexture(512, 256, (g) => {
    drawLogo(g, 10, 0, 250, '#fff'); g.fillStyle = '#fff'; g.font = 'italic 800 96px "Inter Tight Variable", Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('AUTO', 258, 132, 236);
  });
  const streak = { value: -10 }, brake = { value: 0 };

  const paint = bent(new THREE.MeshPhysicalMaterial({
    color: SILVER, metalness: 0.55, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.15,
  }), (sh) => {
    sh.uniforms.uStreak = streak; sh.uniforms.uDecal = { value: decal };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform float uStreak; uniform sampler2D uDecal; float vBlack;${PAINT_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        for (int i = 0; i < 2; i++) {
          vec2 c = vP.zy - vec2(i == 0 ? ${P.wheels[0].toFixed(2)} : ${P.wheels[1].toFixed(2)}, ${P.r.toFixed(3)});
          if (abs(vP.x) > .55 && length(c) < ${P.arch.toFixed(3)}) discard;
        }
        float ax = abs(vP.x);
        float skirt = 1. - aa(.275, vP.y);
        float rearB = 1. - aa(.27 + .22 * smoothstep(1.74, 2.0, vP.z), vP.y);
        float front = 1. - aa(.27 + .14 * smoothstep(-1.86, -2.08, vP.z), vP.y);
        vBlack = max(max(skirt, rearB), front);
        diffuseColor.rgb = livery(diffuseColor.rgb, vP);
        // знак на двери
        float side = smoothstep(.76, .82, ax) * step(.27, vP.y);
        vec2 duv = vec2((vP.x > 0. ? .36 - vP.z : vP.z + .56) / .92, (vP.y - .40) / .46);
        if (side > .5 && duv.x > 0. && duv.x < 1. && duv.y > 0. && duv.y < 1.) { vec4 t = texture2D(uDecal, duv); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93), t.a); }
        // щели дверей, багажника, капота; жабры и вентиляция
        float g = 0., sl = vP.z + (vP.y - .6) * .10;
        g = max(g, side * (1. - smoothstep(.004, .010, abs(sl + .74))));
        g = max(g, side * (1. - smoothstep(.004, .010, abs(sl - .56))));
        g = max(g, step(1.75, vP.z) * step(.62, vP.y) * (1. - smoothstep(.004, .010, abs(ax - .69))));
        g = max(g, step(2.1, vP.z) * step(ax, .69) * (1. - smoothstep(.004, .010, abs(vP.y - .62))));
        g = max(g, step(vP.z, -.9) * step(.78, vP.y) * (1. - smoothstep(.004, .010, abs(ax - .72))));
        g = max(g, side * step(abs(sl + .90), .055) * step(abs(vP.y - .66), .075) * step(.4, fract((vP.y) * 22.)));
        g = max(g, step(.8, vP.y) * step(abs(ax - .34), .15) * step(abs(vP.z + 1.42), .20) * step(.45, fract(vP.z * 14.)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), max(vBlack, g * .9));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .55, vBlack);')
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float up = max(0., normalize(vNormal).y);
        totalEmissiveRadiance += vec3(1., .82, .6) * .55 * up * up * exp(-pow((vP.z - uStreak) * 2.6, 2.)) * (1. - vBlack);`);
  });
  paint.side = THREE.FrontSide;

  const glass = bent(new THREE.MeshPhysicalMaterial({
    color: SILVER, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25,
  }), (sh) => {
    sh.uniforms.uStreak = streak;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 auv; varying vec2 vA; varying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = auv; vP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vA; varying vec3 vP; uniform float uStreak; float vPaint;${PAINT_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rail = max(aa(.43, vA.y) * (1. - aa(.60, vA.y)), aa(-.10, vA.x) * (1. - aa(.90, vA.x)) * aa(.43, vA.y));
        float cp = aa(${P.cpillar.toFixed(2)} + .55 * (.43 - vA.y), vA.x) * (1. - aa(.60, vA.y));
        vPaint = max(rail, cp);
        float edge = max(1. - smoothstep(.0, .02, abs(vA.y - .43)), 1. - smoothstep(.0, .015, abs(vA.y - .60)));
        float bp = (1. - smoothstep(.02, .03, abs(vA.x - .50))) * (1. - aa(.43, vA.y));
        diffuseColor.rgb = mix(vec3(.010, .013, .017), livery(diffuseColor.rgb, vec3(vP.x, max(vP.y, .9), vP.z)), vPaint);
        // обогрев заднего стекла и граница панорамной крыши
        float rear = aa(.94, vA.x) * aa(.62, vA.y);
        diffuseColor.rgb += rear * .02 * smoothstep(.75, 1., sin(vP.y * 190.));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.004), max(bp, (1. - smoothstep(.008, .018, abs(vA.x - .91))) * aa(.60, vA.y)));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.06, roughnessFactor, vPaint);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vPaint;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float up = max(0., normalize(vNormal).y);
        totalEmissiveRadiance += vec3(1., .82, .6) * .5 * up * exp(-pow((vP.z - uStreak) * 2.6, 2.));`);
  });

  bodyG.add(new THREE.Mesh(body, paint), new THREE.Mesh(cabin, glass));

  const black = bent(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.35, metalness: 0.4 }));
  const matte = bent(new THREE.MeshBasicMaterial({ color: 0x040405 }));
  const chrome = bent(new THREE.MeshStandardMaterial({ color: 0xd8dade, roughness: 0.16, metalness: 1 }));
  const chromeIn = bent(new THREE.MeshStandardMaterial({ color: 0xb8bbc0, roughness: 0.22, metalness: 1, side: THREE.DoubleSide }));
  const add = (g, m) => { const o = new THREE.Mesh(g, m); bodyG.add(o); return o; };

  // днище и колёсные ниши
  add(mergeGeometries([
    new THREE.BoxGeometry(1.24, 0.5, 3.8).translate(0, 0.5, 0),
    new THREE.BoxGeometry(1.62, 0.3, 1.78).translate(0, 0.38, -0.06),
  ]), matte);

  const blk = [], box = (w, h, d, x, y, z) => blk.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  for (const z of P.wheels) for (const s of [-1, 1]) {
    blk.push(new THREE.TorusGeometry(P.arch, 0.02, 8, 40, Math.PI * 1.02).rotateZ(-0.01 * Math.PI).rotateY(Math.PI / 2).translate(s * (z < 0 ? 0.915 : 0.95), P.r, z));
  }
  for (const x of [-0.5, -0.17, 0.17, 0.5]) box(0.016, 0.13, 0.2, x, 0.27, 2.2);      // диффузор
  for (const s of [-1, 1]) {
    box(0.16, 0.025, 0.05, s * 0.86, 0.94, -0.56);                                        // ножки зеркал
    box(0.05, 0.06, 1.85, s * 0.88, 0.16, -0.06);                                         // пороги
    // стойки антикрыла
    blk.push(new THREE.BoxGeometry(0.03, 0.34, 0.17).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, -0.25, 0, 0)).translate(s * 0.46, 1.14, 2.0));
  }
  add(strip(-0.80, 0.80, 0.135, 0.035, -2.30, 0.09, 40), black);                          // сплиттер
  add(mergeGeometries(blk.map((g) => g.toNonIndexed())), black);

  // зеркала и антикрыло
  const blue = [];
  for (const s of [-1, 1]) {
    const g = new THREE.SphereGeometry(1, 20, 14).scale(0.12, 0.075, 0.09), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.035) p.setZ(i, 0.035);
    g.computeVertexNormals(); blue.push(g.translate(s * 0.985, 0.985, -0.58).toNonIndexed());
    const e = new THREE.Shape(); e.moveTo(-0.17, -0.10); e.lineTo(0.17, -0.06); e.lineTo(0.19, 0.12); e.lineTo(-0.12, 0.08); e.closePath();
    blue.push(new THREE.ExtrudeGeometry(e, { depth: 0.022, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(s * 0.86 + 0.011, 1.31, 2.05));
  }
  const solid = bent(new THREE.MeshPhysicalMaterial({ color: 0x0a2f9c, metalness: 0.4, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.04 }));
  add(mergeGeometries(blue), solid);
  const foil = new THREE.Shape(); foil.moveTo(-0.15, 0); foil.quadraticCurveTo(-0.12, 0.035, 0, 0.03); foil.lineTo(0.16, 0.07); foil.lineTo(0.16, 0.058); foil.quadraticCurveTo(0, -0.015, -0.15, 0);
  const wing = new THREE.ExtrudeGeometry(foil, { depth: 1.7, bevelEnabled: false, curveSegments: 10 }).rotateY(-Math.PI / 2).translate(0.85, 1.31, 2.05);
  const silver = bent(new THREE.MeshPhysicalMaterial({ color: SILVER, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.04 }));
  add(wing, silver);

  // задние фонари: два Г-образных блока с янтарным поворотником
  const RZ = 2.275;
  for (const s of [-1, 1]) add(strip(Math.min(s * 0.40, s * 0.925), Math.max(s * 0.40, s * 0.925), 0.815, 0.185, RZ, 0.012, 30), black);
  const lampMat = bent(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), (sh) => {
    sh.uniforms.uBrake = brake;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vU; varying float vX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = uv; vX = abs(position.x);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU; varying float vX; uniform float uBrake;')
      .replace('#include <color_fragment>', `
        float x = (vX - .42) / .49, low = 1. - smoothstep(.36, .40, vU.y);
        float ribs = .75 + .25 * smoothstep(.2, .5, abs(fract(vU.y * 9.) - .5));
        vec2 q = vec2((x - .62) * 2.9, (vU.y - .70) * 1.35);
        float bulb = exp(-dot(q, q) * 5.);
        vec3 red = vec3(.50, .008, .015) * ribs + vec3(1., .16, .10) * bulb;
        vec3 lowC = mix(vec3(.62, .62, .60), vec3(.95, .38, .04), smoothstep(.40, .44, x)) * ribs;
        vec3 c = mix(red, lowC, low * (1. - smoothstep(.86, .89, x)));
        c *= mix(1., .15, 1. - smoothstep(.0, .012, abs(x - .30)));
        c += uBrake * vec3(1., .20, .14) * (1. - low) * (.45 + bulb);
        diffuseColor.rgb = c;`);
  });
  for (const s of [-1, 1]) add(strip(Math.min(s * 0.415, s * 0.91), Math.max(s * 0.415, s * 0.91), 0.815, 0.155, RZ, 0.022, 30), lampMat);

  // передняя оптика: двойные светящиеся кольца, раздельная решётка, воздухозаборник
  const FZ = -2.295, head = bent(new THREE.MeshBasicMaterial({ color: 0xfff6e6, toneMapped: false }));
  const lens = bent(new THREE.MeshPhysicalMaterial({ color: 0x15181d, roughness: 0.1, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03 }));
  const rings = [], cores = [];
  for (const s of [-1, 1]) {
    add(strip(Math.min(s * 0.34, s * 0.86), Math.max(s * 0.34, s * 0.86), 0.615, 0.155, FZ, 0.012, 24), lens);
    for (const x of [0.45, 0.63]) {
      const z = wrap(x, FZ) - 0.016, tilt = -s * (x > 0.5 ? 0.42 : 0.18);
      rings.push(new THREE.TorusGeometry(0.056, 0.0085, 8, 32).rotateY(tilt).translate(s * x, 0.615, z));
      cores.push(new THREE.SphereGeometry(0.04, 16, 10).scale(1, 1, 0.4).rotateY(tilt).translate(s * x, 0.615, z));
    }
  }
  add(mergeGeometries(rings), head); add(mergeGeometries(cores), chrome);
  const kid = (w, h, k) => { const p = new THREE.Shape(); p.moveTo(-w, -h * 0.75); p.quadraticCurveTo(-w * 1.05, h, -w * 0.4, h); p.lineTo(w * 0.7, h); p.quadraticCurveTo(w, h, w, h * 0.5); p.lineTo(w * 0.9, -h * 0.8); p.quadraticCurveTo(w * 0.85, -h, w * 0.4, -h); p.lineTo(-w * 0.6, -h); p.quadraticCurveTo(-w, -h, -w, -h * 0.75); return new THREE.ExtrudeGeometry(p, { depth: k, bevelEnabled: false }); };
  for (const s of [-1, 1]) {
    const place = (g, m, z) => { const o = add(g, m); o.position.set(s * 0.155, 0.625, z); o.scale.x = -s; return o; };
    const k1 = place(kid(0.125, 0.082, 0.03), silver, FZ - 0.03), k2 = place(kid(0.105, 0.064, 0.03), black, FZ - 0.036);
    k1.material.side = k2.material.side = THREE.DoubleSide;
  }
  add(strip(-0.62, 0.62, 0.32, 0.20, FZ, 0.012, 40, 0.25), matte);
  for (const y of [0.27, 0.32, 0.37]) add(strip(-0.58, 0.58, y, 0.008, FZ, 0.016, 30), black);

  // номер
  const plate = bent(new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTexture(512, 116, (g, w, h) => {
    g.fillStyle = '#f4f4f1'; g.beginPath(); g.roundRect(0, 0, w, h, 14); g.fill();
    g.strokeStyle = '#17171a'; g.lineWidth = 6; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 10); g.stroke();
    g.fillStyle = '#d41320'; g.beginPath(); g.roundRect(6, 6, 100, h - 12, [10, 0, 0, 10]); g.fill();
    drawLogo(g, 16, 18, 80, '#fff');
    g.fillStyle = '#17171a'; g.font = '700 74px "Inter Tight Variable", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('DI AUTO', 312, h / 2 + 4);
  }) }));
  add(new THREE.PlaneGeometry(0.60, 0.17).translate(0, 0.765, RZ + 0.012), black);
  add(new THREE.PlaneGeometry(0.52, 0.118).translate(0, 0.755, RZ + 0.018), plate);

  // нижняя панель бампера и четыре круглых выхлопа
  add(strip(-0.80, 0.80, 0.35, 0.22, RZ, 0.004, 40, 0.1), black);
  for (const x of [-0.42, -0.31, 0.31, 0.42]) {
    add(new THREE.CylinderGeometry(0.043, 0.043, 0.16, 20, 1, true).rotateX(Math.PI / 2).translate(x, 0.29, 2.24), chromeIn);
    add(new THREE.CircleGeometry(0.04, 20).translate(x, 0.29, 2.30), matte);
    add(new THREE.TorusGeometry(0.043, 0.006, 6, 24).translate(x, 0.29, 2.32), chrome);
  }

  // колёса
  const W = wheelGeometries(P.r), wheels = [];
  const tireM = bent(new THREE.MeshStandardMaterial({ color: 0x131315, roughness: 0.85 }));
  const rimM = bent(new THREE.MeshStandardMaterial({ color: 0x9da0a6, roughness: 0.24, metalness: 1, side: THREE.DoubleSide }));
  const discM = bent(new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: 0.4, metalness: 0.9 }));
  for (const z of P.wheels) for (const s of [-1, 1]) {
    const steer = new THREE.Group(), spin = new THREE.Group();
    steer.position.set(s * (z < 0 ? 0.815 : 0.84), P.r, z); if (s < 0) spin.scale.x = -1;
    const rim = new THREE.Mesh(W.rim, rimM);
    spin.add(new THREE.Mesh(W.tire, tireM), rim, new THREE.Mesh(W.disc, discM));
    steer.add(spin); car.add(steer); wheels.push({ steer, spin, front: z < 0 });
  }

  // свечение фонарей и тень
  const glow = glowTexture();
  const glowM = bent(new THREE.SpriteMaterial({ map: glow, color: 0xff2418, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  for (const s of [-1, 1]) { const sp = new THREE.Sprite(glowM); sp.position.set(s * 0.72, 0.83, 2.4); sp.scale.set(0.95, 0.6, 1); bodyG.add(sp); }
  const road = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.4).rotateX(-Math.PI / 2), bent(new THREE.MeshBasicMaterial({ map: glow, color: 0xff2010, transparent: true, opacity: 0.30, depthWrite: false, blending: THREE.AdditiveBlending })));
  road.position.set(0, 0.03, 3.1); car.add(road);
  car.add(shadowMesh(2.7, 5.7, 0.85));

  return { group: car, body: bodyG, wheels, streak, brake, glowM, materials: [paint, glass, solid] };
}

let shadowTex;
export function shadowMesh(w, l, opacity) {
  shadowTex ||= canvasTexture(128, 256, (g, W, H) => {
    g.filter = 'blur(14px)'; g.fillStyle = '#000';
    g.beginPath(); g.roundRect(26, 24, W - 52, H - 48, 20); g.fill();
    if (!g.filter || g.filter === 'none') return;
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
    bent(new THREE.MeshBasicMaterial({ map: shadowTex, color: 0x000000, transparent: true, opacity, depthWrite: false })));
  m.position.y = 0.02;
  return m;
}

// ── Трафик: та же форма, упрощённая и слитая в одну геометрию ──
const paintColor = (g, fn) => {
  const p = g.attributes.position, a = g.attributes.auv, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { col.set(fn(p.getX(i), p.getY(i), p.getZ(i), a ? a.getY(i) : 0, a ? a.getX(i) : 0)); col.toArray(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
};

function trafficCar(P, color) {
  const { body, cabin } = shell(P, 30, 12);
  const tail = P === SUV ? 0.98 : 0.855;
  const rearZ = P.z[P.z.length - 1] + 0.055;
  const parts = [
    paintColor(body, (x, y, z) => (y < P.b[5] + 0.1 || (z > 2 && y < P.b[5] + 0.24)) ? 0x101012 : color),
    paintColor(cabin, (x, y, z, v, u) => (v > 0.45 && u > P.gz[2] && u < P.gz[P === SUV ? 6 : 5]) || (v < 0.55 && u > P.cpillar) ? color : 0x0b0e12),
  ];
  for (const z of P.wheels) for (const s of [-1, 1]) {
    parts.push(paintColor(new THREE.CylinderGeometry(P.arch, P.arch, 0.1, 24).rotateZ(Math.PI / 2).translate(s * 0.885, P.r, z), () => 0x050506));
    parts.push(paintColor(new THREE.CylinderGeometry(P.r, P.r, 0.2, 24).rotateZ(Math.PI / 2).translate(s * 0.845, P.r, z), () => 0x151517));
    parts.push(paintColor(new THREE.CylinderGeometry(P.r * 0.66, P.r * 0.66, 0.21, 10).rotateZ(Math.PI / 2).translate(s * 0.847, P.r, z), () => 0x8b8e95));
    parts.push(paintColor(new THREE.SphereGeometry(1, 8, 6).scale(0.12, 0.08, 0.08).translate(s * 1.02, P.y0 + 0.1, -0.66), () => color));
  }
  parts.push(paintColor(new THREE.BoxGeometry(0.54, 0.14, 0.02).translate(0, tail - 0.22, rearZ), () => 0xe9e9e4));
  parts.push(paintColor(strip(-0.86, 0.86, P.b[10] + 0.06, 0.22, rearZ, 0.012, 16), () => 0x141416));
  const lights = [-1, 1].map((s) => {
    const a = s * 0.46, b = s * 0.92;
    const g = strip(Math.min(a, b), Math.max(a, b), tail, P === SUV ? 0.17 : 0.11, rearZ, 0.015, 12);
    return paintColor(g, () => 0xff2a1c);
  });
  return { body: mergeGeometries(parts), lights: mergeGeometries(lights), half: [0.93, rearZ] };
}

function truck(color) {
  const box = (w, h, d, x, y, z, c) => paintColor(new THREE.BoxGeometry(w, h, d).translate(x, y, z), () => c);
  const parts = [
    box(2.4, 2.45, 6.4, 0, 2.15, 0.6, color), box(2.44, 0.1, 6.44, 0, 0.92, 0.6, 0x2a2b2f), box(2.44, 0.08, 6.44, 0, 3.38, 0.6, 0x9da0a6),
    box(2.25, 2.2, 1.7, 0, 1.75, -3.7, 0x2d3036), box(1.2, 0.35, 8, 0, 0.7, 0, 0x101012),
    box(0.05, 2.3, 0.03, 0, 2.15, 3.82, 0x8b8e95), box(0.03, 2.2, 0.04, -0.35, 2.15, 3.83, 0x8b8e95), box(0.03, 2.2, 0.04, 0.35, 2.15, 3.83, 0x8b8e95),
    box(2.3, 0.14, 0.1, 0, 0.58, 3.75, 0x1b1c20), box(0.54, 0.13, 0.03, 0, 0.75, 3.83, 0xe9e9e4),
  ];
  for (const z of [-3.6, 1.6, 2.6]) for (const s of [-1, 1]) parts.push(paintColor(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 20).rotateZ(Math.PI / 2).translate(s * 1.0, 0.48, z), () => 0x121214));
  const lights = [-1, 1].map((s) => box(0.36, 0.13, 0.04, s * 0.92, 0.77, 3.83, 0xff2a1c));
  return { body: mergeGeometries(parts), lights: mergeGeometries(lights), half: [1.2, 3.85], truck: true };
}

export function createTraffic() {
  const bodyM = bent(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.25, envMapIntensity: 1.1 }));
  const lightM = bent(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const decal = bent(new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, map: canvasTexture(512, 512, (g, w) => { drawLogo(g, 56, 56, 400, '#fff'); }) }));
  const defs = [
    ...[0xf1f1ee, 0x26282d, 0x9aa0a8, 0x1f3e63].map((c) => trafficCar(SEDAN, c)),
    ...[0xe8e6e0, 0x17191d, 0x3f4f46].map((c) => trafficCar(SUV, c)),
    truck(0xd41320), truck(0xe6e6e2),
  ];
  return defs.map((d, i) => () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(d.body, bodyM), new THREE.Mesh(d.lights, lightM), shadowMesh(d.half[0] * 2.9, d.half[1] * 2.42, 0.8));
    if (i === 7) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), decal); m.position.set(0, 2.3, 3.86); g.add(m); }
    g.userData = { hw: d.half[0], hl: d.half[1], truck: !!d.truck };
    return g;
  });
}
