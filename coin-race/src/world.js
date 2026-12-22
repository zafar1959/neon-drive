import * as THREE from 'three';
import { bent, canvasTexture } from './materials.js';

// Маршрут доставки: этап меняется вместе с общим счётом монет.
export const STAGES = [
  { name: 'Сеул', at: 0, top: 0x17344f, mid: 0x9c7a78, hor: 0xffb06a, fog: 0xb98a70, sun: 0xffb877, sunI: 2.4, amb: 0xa9b4c8, ambI: 1.0, ground: 0x2c2f33, lit: 0.75, prop: 'city', stars: 0 },
  { name: 'Владивосток', at: 2500, top: 0x3f7899, mid: 0x9fc0c8, hor: 0xf6e3c4, fog: 0xc4cfca, sun: 0xffe9c8, sunI: 2.6, amb: 0xc6d8e0, ambI: 1.35, ground: 0x2f6672, lit: 0.1, prop: 'bridge', stars: 0 },
  { name: 'Байкал', at: 5000, top: 0x2f6fae, mid: 0x86b7dc, hor: 0xe6f1f6, fog: 0xcfe0ea, sun: 0xfff6e4, sunI: 2.9, amb: 0xd4e4f2, ambI: 1.5, ground: 0xe4ebef, lit: 0.05, prop: 'taiga', stars: 0 },
  { name: 'Казань', at: 7500, top: 0x07101c, mid: 0x1c2c44, hor: 0x9a5f45, fog: 0x3b3438, sun: 0xffc48a, sunI: 1.1, amb: 0x7f92b4, ambI: 0.8, ground: 0x17191e, lit: 1, prop: 'city', stars: 1 },
];

const LEN = 260, dummy = new THREE.Object3D();
const rnd = (a, b) => a + Math.random() * (b - a);

export class World {
  constructor(scene) {
    this.scene = scene;
    this.stage = 0; this.mix = {};
    this.time = 0;
    const S0 = STAGES[0];
    this.cur = Object.fromEntries(['top', 'mid', 'hor', 'fog', 'sun', 'amb', 'ground'].map((k) => [k, new THREE.Color(S0[k])]));
    for (const k of ['sunI', 'ambI', 'lit', 'stars']) this.cur[k] = S0[k];

    scene.fog = new THREE.Fog(this.cur.fog, 45, 235);
    this.sun = new THREE.DirectionalLight(this.cur.sun, this.cur.sunI); this.sun.position.set(5, 6, -7);
    this.hemi = new THREE.HemisphereLight(this.cur.amb, 0x4a4038, this.cur.ambI);
    scene.add(this.sun, this.hemi);

    this.buildSky(); this.buildRoad(); this.buildProps();
    this.setStage(0, true);
  }

  buildSky() {
    const u = this.skyU = { top: { value: this.cur.top }, mid: { value: this.cur.mid }, hor: { value: this.cur.hor }, fogC: { value: this.cur.fog }, stars: { value: 0 }, t: { value: 0 } };
    const m = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: u,
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 p; uniform vec3 top, mid, hor, fogC; uniform float stars, t;
        float h(vec2 q){ return fract(sin(dot(q, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 q){ vec2 i=floor(q), f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 q){ return n(q)*.5 + n(q*2.1)*.27 + n(q*4.3)*.14 + n(q*8.7)*.09; }
        void main(){
          vec3 d = normalize(p); float y = d.y;
          vec3 c = mix(hor, mid, smoothstep(.0,.20,y)); c = mix(c, top, smoothstep(.12,.55,y));
          vec3 sd = normalize(vec3(.16,.085,-1.)); float s = max(0., dot(d, sd));
          c += hor * (pow(s, 700.) * 1.4 + pow(s, 40.) * .38 + pow(s, 7.) * .16) * (1. - stars * .75);
          vec2 q = d.xz / (y + .16) * 1.5 + vec2(t * .008, 0.);
          float cl = smoothstep(.50,.80, fbm(q * vec2(1., 2.1))) * smoothstep(.03,.22,y);
          c = mix(c, mix(hor, vec3(1.), .25), cl * .42 * (1. - stars * .7));
          vec2 g = floor(d.xy * 190.); c += stars * step(.9965, h(g)) * h(g + 3.) * smoothstep(.12,.4,y);
          c = mix(fogC, c, smoothstep(-.01, .09, y));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false; m.renderOrder = -10;
    this.sky = m; this.scene.add(m);
  }

  buildRoad() {
    const tex = canvasTexture(1024, 1024, (g, W, H) => {
      g.fillStyle = '#3b3c41'; g.fillRect(0, 0, W, H);
      const im = g.getImageData(0, 0, W, H);
      for (let i = 0; i < im.data.length; i += 4) { const v = (Math.random() - 0.5) * 26; im.data[i] += v; im.data[i + 1] += v; im.data[i + 2] += v; }
      g.putImageData(im, 0, 0);
      const X = (m) => (m / 12 + 0.5) * W;           // ширина полотна 12 м
      for (const l of [-3, 0, 3]) for (const t of [-0.8, 0.8]) {   // накатанные колеи
        const gr = g.createLinearGradient(X(l + t - 0.55), 0, X(l + t + 0.55), 0);
        gr.addColorStop(0, 'rgba(12,12,15,0)'); gr.addColorStop(0.5, 'rgba(12,12,15,.30)'); gr.addColorStop(1, 'rgba(12,12,15,0)');
        g.fillStyle = gr; g.fillRect(X(l + t - 0.55), 0, X(1.1) - X(0), H);
      }
      g.fillStyle = '#eceae2';
      for (const x of [-1.5, 1.5]) g.fillRect(X(x) - 6, 0, 12, H * 0.42);
      for (const x of [-4.7, 4.7]) g.fillRect(X(x) - 7, 0, 14, H);
    });
    tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, LEN / 12); tex.anisotropy = 16;
    this.roadTex = tex;
    const geo = new THREE.PlaneGeometry(12, LEN, 1, 90).rotateX(-Math.PI / 2).translate(0, 0, -LEN / 2 + 20);
    const road = new THREE.Mesh(geo, bent(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.08, envMapIntensity: 0.55 })));
    this.groundM = bent(new THREE.MeshStandardMaterial({ color: this.cur.ground, roughness: 0.95, envMapIntensity: 0.35 }));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, LEN, 1, 90).rotateX(-Math.PI / 2).translate(0, -0.12, -LEN / 2 + 20), this.groundM);
    ground.frustumCulled = road.frustumCulled = false;
    this.ground = ground;
    this.scene.add(ground, road);

    // отбойники с красными световозвращателями
    const railTex = canvasTexture(256, 64, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, 0, H);
      [[0, '#e3e6ea'], [0.2, '#aab0b8'], [0.42, '#5c6169'], [0.55, '#c9ced4'], [0.8, '#8b9099'], [1, '#4a4e55']].forEach((s) => gr.addColorStop(...s));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = '#d41320'; g.fillRect(8, 22, 26, 20);
      g.fillStyle = '#3c4047'; g.fillRect(W - 4, 0, 4, H);
    });
    railTex.wrapS = THREE.RepeatWrapping; railTex.repeat.set(LEN / 4, 1);
    this.railTex = railTex;
    const railM = bent(new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide }));
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(LEN, 0.42, 90, 1).rotateY(Math.PI / 2).translate(s * 5.75, 0.72, -LEN / 2 + 20);
      const r = new THREE.Mesh(g, railM); r.frustumCulled = false; this.scene.add(r);
    }
    this.posts = this.pool(new THREE.BoxGeometry(0.09, 0.8, 0.12), bent(new THREE.MeshStandardMaterial({ color: 0x7d828a, roughness: 0.6, metalness: 0.4 })), 130, (o, i) => {
      o.x = (i % 2 ? 1 : -1) * 5.84; o.y = 0.35; o.z = 16 - Math.floor(i / 2) * 4;
    }, 260);
  }

  pool(geo, mat, count, init, span) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const items = Array.from({ length: count }, (_, i) => { const o = { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, ry: 0, on: true, i }; init(o, i); return o; });
    this.scene.add(mesh);
    const p = { mesh, items, span };
    this.pools = this.pools || []; this.pools.push(p);
    this.write(p);
    return p;
  }

  write(p) {
    p.items.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(0, o.ry, 0);
      const k = o.on ? 1 : 0; dummy.scale.set(o.sx * k, o.sy * k, o.sz * k);
      dummy.updateMatrix(); p.mesh.setMatrixAt(i, dummy.matrix);
    });
    p.mesh.instanceMatrix.needsUpdate = true;
  }

  buildProps() {
    this.litU = { value: this.cur.lit };
    // ── здания с окнами ──
    const bm = bent(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15, envMapIntensity: 0.7 }), (sh) => {
      sh.uniforms.uLit = this.litU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; varying vec3 vN2; flat varying float vS;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vL = position * sc; vN2 = normal; vS = fract(sc.y * 7.31 + sc.x * 3.17);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vL; varying vec3 vN2; flat varying float vS; uniform float uLit; float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + vS * 40.) * 43758.5453); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (abs(vN2.y) < .5) {
            vec2 q = vec2(abs(vN2.x) > .5 ? vL.z : vL.x, vL.y) / vec2(1.5 + vS, 2.6);
            vec2 f = fract(q), c = floor(q);
            float fw = fwidth(q.y) + fwidth(q.x);
            float w = smoothstep(.12,.2,f.x) * smoothstep(.88,.8,f.x) * smoothstep(.2,.28,f.y) * smoothstep(.85,.77,f.y);
            float far = smoothstep(.35, 1., fw);
            float on = step(.48, hh(c));
            vec3 warm = mix(vec3(1.,.70,.38), vec3(.80,.88,1.), step(.80, hh(c + 7.)));
            totalEmissiveRadiance += warm * mix(w * on * (.35 + .65 * hh(c + 3.)), .16, far) * uLit * .95;
            diffuseColor.rgb *= 1. - w * .45 * (1. - far);
          }`);
    });
    const G = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.buildings = this.pool(G, bm, 72, (o, i) => { o.z = 20 - (i >> 1) * 7.2; this.asBuilding(o, i); }, 259.2);
    const cols = [0x4c5563, 0x6a5e58, 0x39424f, 0x7a746c, 0x51606a, 0x5c4a44];
    this.buildings.items.forEach((_, i) => this.buildings.mesh.setColorAt(i, new THREE.Color(cols[i % cols.length])));

    // ── ели ──
    const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 7).translate(0, y, 0);
    const parts = [cone(1.5, 2.4, 1.9), cone(1.15, 2.1, 3.1), cone(0.78, 1.8, 4.2), new THREE.CylinderGeometry(0.16, 0.2, 1, 6).translate(0, 0.4, 0)].map((g, k) => {
      const n = g.toNonIndexed(), p = n.attributes.position, c = new Float32Array(p.count * 3), base = [1.9, 3.1, 4.2, 0][k];
      for (let i = 0; i < p.count; i++) {
        const snow = k < 3 ? THREE.MathUtils.smoothstep(p.getY(i) - base, 0.1, 0.9) : 0;
        const a = k < 3 ? [0.055, 0.17, 0.13] : [0.16, 0.1, 0.07];
        for (let j = 0; j < 3; j++) c[i * 3 + j] = a[j] + (0.93 - a[j]) * snow;
      }
      n.setAttribute('color', new THREE.BufferAttribute(c, 3)); return n;
    });
    const merged = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) merged.setAttribute(k, new THREE.Float32BufferAttribute(parts.flatMap((g) => Array.from(g.attributes[k].array)), 3));
    this.trees = this.pool(merged, bent(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, envMapIntensity: 0.5 })), 150, (o, i) => {
      o.z = 20 - i * (260 / 150); this.asTree(o, i);
    }, 260);

    // ── сопки/горы на горизонте этапов «Владивосток» и «Байкал» ──
    const hill = new THREE.ConeGeometry(1, 1, 9, 4).translate(0, 0.5, 0), hp = hill.attributes.position;
    for (let i = 0; i < hp.count; i++) { const y = hp.getY(i); if (y > 0.05 && y < 0.95) { const k = 1 + Math.sin(i * 12.9898) * 0.16; hp.setX(i, hp.getX(i) * k); hp.setZ(i, hp.getZ(i) * k); } }
    hill.computeVertexNormals();
    this.hills = this.pool(hill, bent(new THREE.MeshStandardMaterial({ color: 0x7d99a5, roughness: 1, flatShading: true, envMapIntensity: 0.4 })), 14, (o, i) => {
      o.z = -i * 20; o.x = (i % 2 ? 1 : -1) * rnd(75, 130); o.y = -1; o.sx = rnd(26, 46); o.sz = rnd(26, 46); o.sy = rnd(16, 38); o.want = [1, 2];
    }, 280);

    // ── мост: пилоны и ванты ──
    const pyl = [];
    const bx = (w, h, d, x, y, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, 0).toNonIndexed(); pyl.push(g); };
    for (const s of [-1, 1]) bx(1.1, 34, 1.5, s * 6.6, 16, s * 0.045);
    bx(12, 1.1, 1.3, 0, 27); bx(13, 0.9, 1.3, 0, 12.5);
    const cab = [];
    for (const s of [-1, 1]) for (let k = 1; k <= 9; k++) for (const d of [-1, 1]) {
      const a = new THREE.Vector3(s * 6.05, 13 + k * 2.1, 0), b = new THREE.Vector3(s * 6.05, 0.8, d * k * 4.7);
      const L = a.distanceTo(b), g = new THREE.CylinderGeometry(0.05, 0.05, L, 4).toNonIndexed();
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1)));
      cab.push(g);
    }
    const all = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) all.setAttribute(k, new THREE.Float32BufferAttribute([...pyl, ...cab].flatMap((g) => Array.from(g.attributes[k].array)), 3));
    this.pylons = this.pool(all, bent(new THREE.MeshStandardMaterial({ color: 0xe9e7df, roughness: 0.6 })), 3, (o, i) => { o.z = -40 - i * 92; o.want = [1]; }, 276);

    // ── фонари ──
    const lampParts = [];
    const mk = (g, c) => { g = g.toNonIndexed(); const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => c).flat(), 3)); lampParts.push(g); };
    mk(new THREE.CylinderGeometry(0.06, 0.1, 8, 6).translate(0, 4, 0), [0.18, 0.19, 0.21]);
    mk(new THREE.BoxGeometry(2.2, 0.08, 0.1).rotateZ(0.08).translate(-1.05, 8.05, 0), [0.18, 0.19, 0.21]);
    mk(new THREE.BoxGeometry(0.8, 0.09, 0.26).rotateZ(0.08).translate(-2.0, 8.0, 0), [3, 2.3, 1.4]);
    const lg = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) lg.setAttribute(k, new THREE.Float32BufferAttribute(lampParts.flatMap((g) => Array.from(g.attributes[k].array)), 3));
    this.lamps = this.pool(lg, bent(new THREE.MeshBasicMaterial({ vertexColors: true })), 18, (o, i) => {
      o.x = i % 2 ? 6.4 : -6.4; o.ry = i % 2 ? 0 : Math.PI; o.z = 10 - (i >> 1) * 29; o.want = [0, 1, 3];
    }, 261);

    for (const p of [this.hills, this.pylons, this.lamps]) p.items.forEach((o) => { o.on = o.want.includes(0); });
    for (const p of this.pools) this.write(p);
  }

  asBuilding(o, i) {
    const near = i % 4 < 2, s = i % 2 ? 1 : -1;
    o.sx = rnd(7, 13); o.sz = rnd(6, 11); o.sy = near ? rnd(7, 24) : rnd(24, 62);
    o.x = s * ((near ? rnd(11, 15) : rnd(27, 44)) + o.sx / 2); o.y = -0.2;
    o.on = STAGES[this.stage].prop === 'city';
  }
  asTree(o, i) {
    const s = i % 2 ? 1 : -1, d = Math.pow(Math.random(), 1.7);
    o.x = s * (9 + d * 48); o.sx = o.sz = rnd(0.8, 1.5); o.sy = rnd(0.9, 1.9) * (1 + d * 0.4); o.ry = rnd(0, 6); o.y = -0.1;
    o.on = STAGES[this.stage].prop === 'taiga';
  }

  setStage(i, now) {
    this.stage = i;
    if (now) {
      const T = STAGES[i];
      for (const k of Object.keys(this.cur)) this.cur[k].isColor ? this.cur[k].set(T[k]) : (this.cur[k] = T[k]);
      for (const p of this.pools) p.items.forEach((o, n) => this.respawn(p, o, n));
      for (const p of this.pools) this.write(p);
    }
  }

  respawn(p, o, i) {
    if (p === this.buildings) this.asBuilding(o, i);
    else if (p === this.trees) this.asTree(o, i);
    else if (o.want) o.on = o.want.includes(this.stage);
  }

  update(dt, dist) {
    this.time += dt;
    const T = STAGES[this.stage], k = 1 - Math.exp(-dt * 0.9), c = this.cur;
    for (const key of Object.keys(c)) c[key].isColor ? c[key].lerp(tmp.set(T[key]), k) : (c[key] += (T[key] - c[key]) * k);
    this.scene.fog.color.copy(c.fog);
    this.sun.color.copy(c.sun); this.sun.intensity = c.sunI;
    this.hemi.color.copy(c.amb); this.hemi.intensity = c.ambI;
    this.groundM.color.copy(c.ground); this.litU.value = c.lit;
    this.skyU.stars.value = c.stars; this.skyU.t.value = this.time;
    this.roadTex.offset.y = (this.roadTex.offset.y + dist / 12) % 1;
    this.railTex.offset.x = (this.railTex.offset.x + dist / 4) % 1;
    if (!dist) return;
    for (const p of this.pools) {
      p.items.forEach((o, i) => { o.z += dist; if (o.z > 24) { o.z -= p.span; this.respawn(p, o, i); } });
      this.write(p);
    }
  }
}
const tmp = new THREE.Color();
