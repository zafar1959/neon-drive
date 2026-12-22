import * as THREE from 'three';
import { bend, bent, canvasTexture, glowTexture } from './materials.js';
import { createHeroCar, createTraffic } from './car.js';
import { createEnvironment } from './env.js';
import { World, STAGES } from './world.js';
import { drawLogo } from './logo.js';

export { STAGES };
export const COIN_VALUE = 10;
const LANE = 3, FAR = -190, MAX_COINS = 90;
const lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const pick = (a) => a[(Math.random() * a.length) | 0];

export class Game {
  constructor(canvas, sound, on) {
    this.sound = sound; this.on = on; this.mode = 'show';
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2); r.setPixelRatio(this.dpr);
    const s = this.scene = new THREE.Scene();
    s.environment = createEnvironment(r); s.environmentIntensity = 0.85;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
    this.world = new World(s);
    this.car = createHeroCar(); s.add(this.car.group);
    this.makers = createTraffic(); this.free = this.makers.map(() => []); this.cars = [];
    this.buildCoins(); this.buildPowerups(); this.buildFx();
    this.reset(0);
    this.resize(); addEventListener('resize', () => this.resize());
    this.last = performance.now(); this.slow = 0; this.t = 0;
    const loop = (now) => { requestAnimationFrame(loop); this.frame(now); };
    requestAnimationFrame(loop);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.portrait = w / h < 0.85;
    this.camera.updateProjectionMatrix();
  }

  buildCoins() {
    const face = canvasTexture(256, 256, (g, W) => {
      const c = W / 2, gr = g.createRadialGradient(c * 0.7, c * 0.6, 10, c, c, c);
      gr.addColorStop(0, '#fff3cf'); gr.addColorStop(0.55, '#f5bd4a'); gr.addColorStop(1, '#c47d17');
      g.fillStyle = gr; g.fillRect(0, 0, W, W);
      g.lineWidth = 12; g.strokeStyle = '#b06a10'; g.beginPath(); g.arc(c, c, c - 26, 0, 7); g.stroke();
      g.lineWidth = 4; g.strokeStyle = '#ffe9b0'; g.beginPath(); g.arc(c, c, c - 20, 0, 7); g.stroke();
      drawLogo(g, 51, 54, 160, '#8a4d08'); drawLogo(g, 47, 49, 160, '#fff1c9');
    });
    const back = face.clone(); back.center.set(0.5, 0.5); back.rotation = Math.PI; // у цилиндра нижний торец развёрнут на 180°
    const side = (map) => bent(new THREE.MeshStandardMaterial({ map, metalness: 0.55, roughness: 0.28, emissive: 0xffa31a, emissiveIntensity: 0.18, emissiveMap: map }));
    const edge = bent(new THREE.MeshStandardMaterial({ color: 0xe09a2a, metalness: 0.9, roughness: 0.25, emissive: 0x7a4300, emissiveIntensity: 0.35 }));
    const geo = new THREE.CylinderGeometry(0.52, 0.52, 0.11, 32).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
    const m = this.coinMesh = new THREE.InstancedMesh(geo, [edge, side(face), side(back)], MAX_COINS);
    m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(m);
    const sh = this.coinShadow = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 16).rotateX(-Math.PI / 2).scale(1, 1, 0.5),
      bent(new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false })), MAX_COINS);
    sh.frustumCulled = false; this.scene.add(sh);
    this.coins = [];
  }

  buildPowerups() {
    const red = bent(new THREE.MeshStandardMaterial({ color: 0xd41320, roughness: 0.3, metalness: 0.2, emissive: 0xd41320, emissiveIntensity: 0.35 }));
    const white = bent(new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.3, metalness: 0.6 }));
    const magnet = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.15, 12, 28, Math.PI), red); magnet.add(arc);
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 16), red); a.position.set(s * 0.42, -0.15, 0);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.2, 16), white); b.position.set(s * 0.42, -0.4, 0); magnet.add(a, b);
    }
    const shield = new THREE.Group(), sp = new THREE.Shape();
    sp.moveTo(0, 0.6); sp.quadraticCurveTo(0.3, 0.45, 0.52, 0.42); sp.quadraticCurveTo(0.55, -0.25, 0, -0.62); sp.quadraticCurveTo(-0.55, -0.25, -0.52, 0.42); sp.quadraticCurveTo(-0.3, 0.45, 0, 0.6);
    const ex = (k, d, mat) => new THREE.Mesh(new THREE.ExtrudeGeometry(sp, { depth: d, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 16 }).translate(0, 0, -d / 2).scale(k, k, 1), mat);
    const blue = bent(new THREE.MeshStandardMaterial({ color: 0x3fb4e8, roughness: 0.25, metalness: 0.3, emissive: 0x1c84b8, emissiveIntensity: 0.6 }));
    shield.add(ex(1, 0.12, white), ex(0.78, 0.2, blue));
    const glow = glowTexture();
    this.powers = [['magnet', magnet, 0xff5a4a], ['shield', shield, 0x6fd0ff]].map(([kind, obj, color]) => {
      const g = new THREE.Group(); obj.scale.setScalar(1.15); g.add(obj);
      const s = new THREE.Sprite(bent(new THREE.SpriteMaterial({ map: glow, color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })));
      s.scale.setScalar(3); g.add(s); g.visible = false; this.scene.add(g);
      return { kind, g, obj, live: false };
    });
    // купол щита вокруг машины
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { o: { value: 0 } },
      vertexShader: 'varying float f; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); vec3 n = normalize(normalMatrix * normal); f = pow(1. - abs(dot(n, normalize(-m.xyz))), 2.4); gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float f; uniform float o; void main(){ gl_FragColor = vec4(.35,.78,1., f * o); }',
    }));
    this.dome.scale.set(1.5, 1.15, 2.95); this.dome.position.y = 0.65; this.car.group.add(this.dome);
  }

  buildFx() {
    const n = this.fxN = 160, g = new THREE.BufferGeometry();
    this.fx = Array.from({ length: n }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-999), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.fxPts = new THREE.Points(g, bent(new THREE.PointsMaterial({ size: 0.3, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    this.fxPts.frustumCulled = false; this.scene.add(this.fxPts); this.fxI = 0;
    // полосы скорости
    const L = this.lineN = 34, lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L * 6), 3));
    this.lines = Array.from({ length: L }, () => ({ x: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 9), y: 0.6 + Math.random() * 7, z: -Math.random() * 90 }));
    this.lineMesh = new THREE.LineSegments(lg, bent(new THREE.LineBasicMaterial({ color: 0xfff0d8, transparent: true, opacity: 0, depthWrite: false })));
    this.lineMesh.frustumCulled = false; this.scene.add(this.lineMesh);
  }

  burst(x, y, z, n, color, power) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const f = this.fx[this.fxI = (this.fxI + 1) % this.fxN];
      f.life = f.max = 0.35 + Math.random() * 0.35; f.p.set(x, y, z); f.c = c;
      f.v.set((Math.random() - 0.5) * power, Math.random() * power * 0.8, (Math.random() - 0.3) * power);
    }
  }

  reset(wallet, cap = 10000) {
    this.wallet = wallet; this.cap = cap; this.run = 0; this.lane = 1; this.x = 0; this.lean = 0; this.steer = 0;
    this.speed = 0; this.elapsed = 0; this.lives = 3; this.inv = 0; this.shake = 0; this.magnet = 0; this.shield = false; this.combo = 0; this.comboT = 0;
    this.nextRow = 0; this.safe = 1; this.rows = 0; this.hitSlow = 1;
    for (const c of this.cars || []) this.recycle(c); this.cars = []; this.coins = [];
    this.powers?.forEach((p) => { p.live = false; p.g.visible = false; });
    this.applyStage(true);
  }

  applyStage(now) {
    const total = this.wallet + this.run;
    let i = 0; STAGES.forEach((s, k) => { if (total >= s.at) i = k; });
    if (now || i !== this.world.stage) { this.world.setStage(i, now); if (!now) this.on.stage?.(STAGES[i].name); }
  }

  start(wallet, cap) { this.reset(wallet, cap); this.mode = 'ready'; }
  go() {
    this.mode = 'run'; this.speed = 14;
    // первые машины и монеты уже на дороге, чтобы не ехать по пустой трассе
    for (let z = -62; z > FAR;) { this.spawnRow(z); z -= this.nextRow; if (z <= FAR) this.nextRow = FAR - z; }
  }
  pause(v) { if (this.mode === 'run' && v) this.mode = 'pause'; else if (this.mode === 'pause' && !v) this.mode = 'run'; }
  move(d) {
    if (this.mode !== 'run') return;
    const n = Math.max(0, Math.min(2, this.lane + d));
    if (n !== this.lane) { this.lane = n; this.sound.tone(260, 140, 0.12, 0.05, 'triangle'); }
  }

  spawnCar(kind, lane, z) {
    const g = this.free[kind].pop() || this.makers[kind]();
    g.visible = true; g.position.set((lane - 1) * LANE, 0, z); this.scene.add(g);
    this.cars.push({ g, kind, z, hw: g.userData.hw, hl: g.userData.hl, hit: false });
  }
  recycle(c) { this.scene.remove(c.g); this.free[c.kind].push(c.g); }

  spawnRow(z = FAR) {
    const diff = Math.min(1, this.elapsed / 80);
    this.rows++;
    const prev = this.safe;
    const next = Math.random() < 0.62 ? pick([0, 1, 2].filter((l) => Math.abs(l - prev) === 1)) : prev;
    const others = [0, 1, 2].filter((l) => l !== next);
    const two = this.rows > 3 && Math.random() < 0.18 + diff * 0.55;
    const gap = 19 + this.speed * 0.40;
    const kind = () => (Math.random() < 0.2 ? pick([7, 8]) : (Math.random() * 7) | 0);
    let truck = false;
    for (const l of two ? others : [pick(others)]) {
      let k = kind(); if (truck && k > 6) k = 1; if (k > 6) truck = true;
      this.spawnCar(k, l, z - Math.random() * 2);
    }
    // монеты ведут из прежней безопасной полосы в новую, иногда заманивают в рискованную
    const r = Math.random();
    if (r < 0.80) {
      const risky = r > 0.62 && !two, lane = risky ? others.find((l) => l !== prev) ?? next : next;
      const n = 6, from = z + gap - 5, to = z + (risky ? 9 : 3), arc = Math.random() < 0.2;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), e = THREE.MathUtils.smoothstep(t, 0.15, 0.7);
        this.addCoin(lerp(prev - 1, lane - 1, e) * LANE, arc ? 0.95 + Math.sin(t * Math.PI) * 0.4 : 0.95, lerp(from, to, t));
      }
    } else if (this.rows > 5 && this.rows - (this.lastPower || 0) > 7) {
      const need = this.lives < 3 || Math.random() < 0.45;
      const p = this.powers[need && !this.shield ? 1 : 0];
      if (!p.live) { p.live = true; p.g.visible = true; p.g.position.set((next - 1) * LANE, 1.15, z); this.lastPower = this.rows; }
    }
    this.safe = next; this.nextRow = gap;
  }
  addCoin(x, y, z) { if (this.coins.length < MAX_COINS) this.coins.push({ x, y, z }); }

  hit(c) {
    c.hit = true;
    if (this.inv > 0) return;
    this.sound.crash(); this.shake = 1;
    this.burst(this.x + Math.sign(c.g.position.x - this.x) * 0.8, 0.8, -2, 26, 0xffb060, 11);
    try { navigator.vibrate?.(80); } catch {}
    this.on.haptic?.('heavy');
    if (this.shield) { this.shield = false; this.inv = 1.4; this.on.toast?.('Щит спас!'); this.on.hud?.(this); return; }
    this.lives--; this.inv = 1.8; this.hitSlow = 0.5; this.combo = 0; this.on.hud?.(this); this.on.hurt?.();
    if (this.lives <= 0) { if (c.z < 0) c.z = -(c.hl + 2.3); this.speed = Math.min(this.speed, 5); this.finish('crash'); }
  }

  finish(why) {
    this.mode = 'over'; this.overT = 0; this.sound.engine(0, false);
    this.on.over?.({ coins: this.run, why, time: this.elapsed });
  }

  frame(now) {
    const raw = (now - this.last) / 1000; this.last = now;
    const dt = Math.min(0.05, raw); this.t += dt;
    // держим плавность на слабых телефонах: понижаем разрешение
    if (this.mode === 'run' && raw < 0.2) {
      this.slow = damp(this.slow, raw > 0.024 ? 1 : 0, 0.8, raw);
      if (this.slow > 0.75 && this.dpr > 0.9) { this.dpr = Math.max(0.85, this.dpr * 0.82); this.renderer.setPixelRatio(this.dpr); this.resize(); this.slow = 0; }
    }
    if (this.mode === 'pause' || document.hidden) return;
    let dist = 0;
    if (this.mode === 'run') dist = this.step(dt);
    else if (this.mode === 'over') { this.speed = damp(this.speed, 0, 2.4, dt); dist = this.speed * dt; this.moveObjects(dt, dist * 0.68); }
    else if (this.mode === 'ready') { this.speed = damp(this.speed, 11, 2, dt); dist = this.speed * dt; }
    else { if (this.cars.length || this.coins.length) this.reset(this.wallet + this.run, this.cap); this.speed = damp(this.speed, 9, 1.5, dt); dist = this.speed * dt; }
    this.world.update(dt, dist);
    this.pose(dt, dist); this.drawCoins(); this.drawFx(dt, dist);
    this.renderer.render(this.scene, this.camera);
  }

  step(dt) {
    this.elapsed += dt; this.inv = Math.max(0, this.inv - dt); this.magnet = Math.max(0, this.magnet - dt);
    this.comboT -= dt; if (this.comboT < 0) this.combo = 0;
    this.hitSlow = damp(this.hitSlow, 1, 0.9, dt);
    this.speed = damp(this.speed, (27 + 31 * (1 - Math.exp(-this.elapsed / 55))) * this.hitSlow, 2.2, dt);
    this.sound.engine(Math.min(1, this.speed / 60), true);
    const dist = this.speed * dt, rel = dist * 0.68;       // поток машин едет попутно
    this.nextRow -= rel; if (this.nextRow <= 0) this.spawnRow();
    this.moveObjects(dt, rel);
    for (const c of this.cars) {
      if (!c.hit && Math.abs(c.z) < c.hl + 2.05 && Math.abs(c.g.position.x - this.x) < c.hw + 0.72) this.hit(c);
      if (this.mode !== 'run') return dist;
    }
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i], dx = this.x - c.x;
      if (this.magnet > 0 && c.z > -17 && c.z < 2) { const k = Math.min(1, dt * 11); c.x += dx * k; c.z += (-0.5 - c.z) * k * 0.7; }
      if (c.z > -2.7 && c.z < 2.4 && Math.abs(dx) < 1.35) { this.coins.splice(i, 1); this.collect(c); if (this.mode !== 'run') return dist; }
    }
    for (const p of this.powers) if (p.live && Math.abs(p.g.position.z) < 2.6 && Math.abs(p.g.position.x - this.x) < 1.5) {
      p.live = false; p.g.visible = false; this.sound.power(); this.on.haptic?.('medium');
      if (p.kind === 'magnet') { this.magnet = 8; this.on.toast?.('Магнит: 8 секунд'); } else { this.shield = true; this.on.toast?.('Щит активен'); }
      this.burst(this.x, 1.2, -1, 16, p.kind === 'magnet' ? 0xff6a5a : 0x70d0ff, 7); this.on.hud?.(this);
    }
    return dist;
  }

  collect(c) {
    this.run = Math.min(this.run + COIN_VALUE, Math.max(0, this.cap - this.wallet));
    this.sound.coin(this.combo++); this.comboT = 0.7;
    this.burst(c.x, c.y, Math.max(c.z, -2), 5, 0xffc64a, 5); this.on.haptic?.('light');
    this.applyStage(); this.on.hud?.(this);
    if (this.wallet + this.run >= this.cap) this.finish('max');
  }

  moveObjects(dt, rel) {
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i]; c.z += rel; c.g.position.z = c.z;
      if (c.z > 16) { this.recycle(c); this.cars.splice(i, 1); }
    }
    for (let i = this.coins.length - 1; i >= 0; i--) { this.coins[i].z += rel; if (this.coins[i].z > 8) this.coins.splice(i, 1); }
    for (const p of this.powers) if (p.live) {
      p.g.position.z += rel; p.obj.rotation.y = Math.sin(this.t * 2.4) * 0.7; p.g.position.y = 1.15 + Math.sin(this.t * 3) * 0.12;
      if (p.g.position.z > 8) { p.live = false; p.g.visible = false; }
    }
  }

  pose(dt, dist) {
    const C = this.car, tx = (this.lane - 1) * LANE, px = this.x, playing = this.mode !== 'show';
    this.x = damp(this.x, playing ? tx : 0, 11, dt);
    const vx = (this.x - px) / Math.max(dt, 1e-3);
    this.steer = damp(this.steer, THREE.MathUtils.clamp(-vx * 0.022, -0.28, 0.28), 12, dt);
    this.lean = damp(this.lean, vx * 0.0065, 9, dt);
    C.group.position.x = this.x; C.group.rotation.y = this.steer;
    C.body.rotation.z = this.lean + Math.sin(this.t * 23) * 0.0012 * (this.speed > 5 ? 1 : 0);
    C.body.position.y = Math.sin(this.t * 17) * 0.004;
    for (const w of C.wheels) { w.spin.rotation.x -= dist / 0.35; if (w.front) w.steer.rotation.y = this.steer * 0.9; }
    C.group.visible = !(this.mode === 'run' && this.inv > 0 && !this.calm && Math.sin(this.t * 34) > 0.35);
    C.brake.value = damp(C.brake.value, this.mode === 'over' || this.hitSlow < 0.9 ? 1 : 0, 10, dt);
    C.glowM.opacity = 0.42 + C.brake.value * 0.4;
    // блик фонаря, пробегающий по кузову
    const lamp = this.world.lamps.items[1]; C.streak.value = lamp.on ? ((lamp.z % 14.5) + 14.5) % 14.5 * 1.1 - 5 : -20;
    const d = this.dome.material.uniforms.o; d.value = damp(d.value, this.shield ? 0.75 + Math.sin(this.t * 5) * 0.15 : 0, 8, dt); this.dome.visible = d.value > 0.02;

    bend.value.x = damp(bend.value.x, playing ? Math.sin(this.t * 0.16) * 0.00055 : 0.0003, 0.8, dt); bend.value.y = -0.00042;

    const cam = this.camera, k = Math.min(1, this.speed / 58);
    this.shake = damp(this.shake, 0, 5, dt);
    if (!playing) {
      // витрина: облёт машины; на телефоне держим её в верхней части экрана
      const a = this.calm ? 0.62 : 0.62 + Math.sin(this.t * 0.22) * 0.5, R = this.portrait ? 8.6 : 7.6;
      cam.fov = this.portrait ? 48 : 38;
      cam.position.set(Math.sin(a) * R, 1.75 + Math.sin(this.t * 0.17) * 0.25, Math.cos(a) * R);
      cam.lookAt(0, 0.7, 0);
      const w = innerWidth, h = innerHeight;
      if (this.portrait) cam.setViewOffset(w, h, 0, h * 0.2, w, h); else cam.setViewOffset(w, h, w * 0.19, 0, w, h);
      this.blend = 0;
    } else {
      if (cam.view) cam.clearViewOffset();
      this.blend = Math.min(1, (this.blend ?? 1) + dt * 1.1);
      const b = this.blend * this.blend * (3 - 2 * this.blend), sh = this.calm ? 0 : this.shake;
      cam.fov = lerp(48, (this.portrait ? 66 : 50) + k * (this.calm ? 3 : 11), b);
      const y = this.portrait ? 3.9 : 3.1, z = this.portrait ? 8.4 : 8.0;
      cam.position.set(lerp(3, this.x * 0.72, b) + (Math.random() - 0.5) * sh * 0.35, lerp(1.6, y, b) + (Math.random() - 0.5) * sh * 0.3, z - k * 0.6);
      cam.lookAt(this.x * lerp(1, 0.62, b), lerp(0.8, 1.0, b), -5);
    }
    cam.updateProjectionMatrix();
    this.world.sky.position.copy(cam.position);
  }

  drawCoins() {
    const o = this._o ||= new THREE.Object3D(), n = this.coins.length;
    this.coins.forEach((c, i) => {
      o.position.set(c.x, c.y, c.z); o.rotation.set(0, this.t * 3.1 + c.z * 0.06, 0); o.updateMatrix(); this.coinMesh.setMatrixAt(i, o.matrix);
      o.position.y = 0.035; o.rotation.set(0, 0, 0); o.updateMatrix(); this.coinShadow.setMatrixAt(i, o.matrix);
    });
    this.coinMesh.count = this.coinShadow.count = n;
    this.coinMesh.instanceMatrix.needsUpdate = this.coinShadow.instanceMatrix.needsUpdate = true;
  }

  drawFx(dt, dist) {
    const p = this.fxPts.geometry.attributes.position, c = this.fxPts.geometry.attributes.color;
    this.fx.forEach((f, i) => {
      if (f.life <= 0) { p.setXYZ(i, 0, -999, 0); return; }
      f.life -= dt; f.v.y -= 14 * dt; f.p.addScaledVector(f.v, dt); const k = Math.max(0, f.life / f.max) * 1.6;
      p.setXYZ(i, f.p.x, f.p.y, f.p.z); c.setXYZ(i, f.c.r * k, f.c.g * k, f.c.b * k);
    });
    p.needsUpdate = c.needsUpdate = true;
    const l = this.lineMesh.geometry.attributes.position, k = this.calm ? 0 : Math.max(0, (this.speed - 32) / 26);
    this.lineMesh.material.opacity = k * 0.35; this.lineMesh.visible = k > 0.02;
    this.lines.forEach((q, i) => { q.z += dist * 1.5; if (q.z > 6) q.z -= 95; l.setXYZ(i * 2, q.x, q.y, q.z); l.setXYZ(i * 2 + 1, q.x, q.y, q.z - 2 - k * 5); });
    l.needsUpdate = true;
  }
}
