// Stylised outdoor props: pine trees, rocks, campfires, lamp posts, helicopter …
import * as THREE from 'three';
import { MeshBuilder, materials } from './builder.js';
import { mulberry32 } from '../util.js';

const C = (h) => new THREE.Color(h);

// ---------- Pine tree (soft scalloped tiers like a cartoon cake) ----------
function tierGeo(rBottom, height, scallops, seed, segs = 40) {
  const rnd = mulberry32(seed);
  const pts = [];
  // profile from tip to under-rim
  const N = segs > 20 ? 8 : 5;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = rBottom * Math.pow(t, 0.9) * (1 + 0.08 * Math.sin(t * Math.PI));
    pts.push(new THREE.Vector2(Math.max(0.001, r), height * (1 - t)));
  }
  pts.push(new THREE.Vector2(rBottom * 0.96, -height * 0.07));
  pts.push(new THREE.Vector2(rBottom * 0.7, -height * 0.1));
  pts.push(new THREE.Vector2(0.001, height * 0.05));
  const geo = new THREE.LatheGeometry(pts, segs);
  const pos = geo.attributes.position;
  const ph = rnd() * 6;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const rimF = Math.max(0, 1 - y / height); // stronger near rim
    const wob = Math.cos(a * scallops + ph);
    const s = 1 + 0.07 * wob * rimF * rimF;
    pos.setXYZ(i, x * s, y - 0.07 * height * (0.5 - 0.5 * wob) * rimF * rimF * rimF, z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

export function makeTreeGeometry(variant = 0, segs = 40) {
  const b = new MeshBuilder();
  const tall = variant === 1;
  const H = tall ? 12 : 9.5;
  b.cyl('flat', 0.22, 0.34, H * 0.55, 0, H * 0.27, 0, 0x6b4a2f, { seg: 8 });
  const tiers = tall ? 5 : 4;
  const greens = [0x2f9a4a, 0x33a650, 0x38ad55, 0x3cb45b, 0x44bd62];
  let y = tall ? 3.2 : 2.9;
  for (let t = 0; t < tiers; t++) {
    const f = 1 - t / (tiers + 0.6);
    const r = (tall ? 3.0 : 2.8) * f + 0.35;
    const h = (tall ? 3.1 : 2.8) * (0.75 + f * 0.35);
    const g = tierGeo(r, h, 7 + t, variant * 31 + t * 7, segs);
    const base = C(greens[t % greens.length]);
    b.geo('flat', g, (c, x, yy, z, nx, ny, nz) => {
      // soft gradient: lighter towards the tip, darker underside
      c.copy(base).multiplyScalar(0.8 + 0.35 * Math.max(0, Math.min(1, yy / h)));
      if (ny < -0.2) c.multiplyScalar(0.6);
    }, 0, y, 0);
    y += h * 0.58;
  }
  return b.mergedGeometry();
}

export function makeRockGeometry(seed) {
  const rnd = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  const map = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getX(i).toFixed(3) + pos.getY(i).toFixed(3) + pos.getZ(i).toFixed(3);
    if (!map.has(k)) map.set(k, 0.8 + rnd() * 0.35);
    const s = map.get(k);
    pos.setXYZ(i, pos.getX(i) * s * 1.2, pos.getY(i) * s * 0.75, pos.getZ(i) * s);
  }
  const g = geo.toNonIndexed(); g.computeVertexNormals();
  const b = new MeshBuilder();
  b.geo('flat', g, (c, x, y, z, nx, ny) => { c.setRGB(0.48, 0.52, 0.6); if (ny > 0.7) c.setRGB(0.93, 0.95, 1); });
  return b.mergedGeometry();
}

// ---------- Campfire pit ----------
export function buildCampfire(b, x, y, z, big = false) {
  const R = big ? 1.25 : 0.8, n = big ? 12 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = (big ? 0.34 : 0.27) * (0.85 + ((i * 37) % 10) / 30);
    const geo = new THREE.IcosahedronGeometry(s, 1);
    b.geo('flat', geo, 0x8c93a3, x + Math.cos(a) * R, y + s * 0.45, z + Math.sin(a) * R, i, a, 0, 1.15, 0.7, 1);
  }
  // charcoal bed
  b.cyl('flat', R * 0.8, R * 0.85, 0.06, x, y + 0.03, z, 0x2b2522, { seg: 14 });
  // teepee logs
  const L = big ? 1.5 : 1.05;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    b.cyl('flat', 0.07, 0.09, L, x + Math.cos(a) * L * 0.28, y + L * 0.38, z + Math.sin(a) * L * 0.28, i % 2 ? 0x7a4a2a : 0x8f5a33,
      { rz: Math.cos(a) * 0.55, rx: -Math.sin(a) * 0.55, seg: 6 });
  }
  b.cyl('flat', 0.08, 0.08, L * 0.9, x, y + 0.12, z, 0x6e4325, { rz: Math.PI / 2, ry: 0.6, seg: 6 });
}

// ---------- Flames (animated sprites) ----------
import { flameTex, dotTex } from './textures.js';
export class FireFX {
  constructor(scale = 1) {
    this.group = new THREE.Group();
    this.scale = scale;
    this.flames = [];
    const tex = flameTex();
    for (let i = 0; i < 7; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, color: i < 3 ? 0xffc04a : 0xff7a1a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const s = new THREE.Sprite(m);
      s.userData = { ph: Math.random() * 10, ox: (Math.random() - 0.5) * 0.5, oz: (Math.random() - 0.5) * 0.5, sp: 0.7 + Math.random() * 0.6 };
      this.group.add(s); this.flames.push(s);
    }
    // glow disc
    const gm = new THREE.SpriteMaterial({ map: dotTex(), color: 0xff9a3a, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glow = new THREE.Sprite(gm); this.glow.scale.set(3 * scale, 2 * scale, 1); this.glow.position.y = 0.5 * scale;
    this.group.add(this.glow);
    // embers
    const N = 24, pos = new Float32Array(N * 3);
    this.embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)),
      new THREE.PointsMaterial({ color: 0xffb347, size: 0.07, map: dotTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.emberData = Array.from({ length: N }, () => ({ t: Math.random() * 2, x: 0, z: 0, vx: 0, vz: 0 }));
    this.group.add(this.embers);
    this.intensity = 1;
  }
  update(dt, time) {
    const s = this.scale * (0.5 + this.intensity * 0.5);
    for (const f of this.flames) {
      const u = f.userData;
      const t = time * 3.2 * u.sp + u.ph;
      const h = (0.9 + Math.sin(t) * 0.25 + Math.sin(t * 2.7) * 0.12) * s;
      f.scale.set(0.55 * s * (0.9 + Math.sin(t * 1.3) * 0.1), h, 1);
      f.position.set(u.ox * s + Math.sin(t * 0.7) * 0.04, h * 0.42 + 0.05, u.oz * s);
      f.material.opacity = 0.75 + Math.sin(t * 2.1) * 0.2;
    }
    this.glow.material.opacity = 0.35 + Math.sin(time * 7) * 0.05 + Math.sin(time * 13) * 0.03;
    const p = this.embers.geometry.attributes.position;
    for (let i = 0; i < this.emberData.length; i++) {
      const e = this.emberData[i];
      e.t += dt;
      if (e.t > 1.8) { e.t = 0; e.x = (Math.random() - 0.5) * 0.4 * s; e.z = (Math.random() - 0.5) * 0.4 * s; e.vx = (Math.random() - 0.5) * 0.4; e.vz = (Math.random() - 0.5) * 0.4; }
      p.setXYZ(i, e.x + e.vx * e.t, 0.3 + e.t * 1.3 * s, e.z + e.vz * e.t);
    }
    p.needsUpdate = true;
  }
}

// ---------- Street lamp ----------
export function buildLampPost(b, x, z, h = 5.4) {
  b.cyl('metal', 0.07, 0.11, h, x, h / 2, z, 0x2a2d33, { seg: 8 });
  b.cyl('metal', 0.16, 0.2, 0.25, x, 0.12, z, 0x2a2d33, { seg: 8 });
  b.box('metal', 0.42, 0.06, 0.42, x, h + 0.02, z, 0x2a2d33);
  b.box('glow', 0.3, 0.42, 0.3, x, h + 0.27, z, 0xffcf7a);
  b.cyl('metal', 0.05, 0.3, 0.2, x, h + 0.58, z, 0x2a2d33, { seg: 4, ry: Math.PI / 4 });
  b.sphere('metal', 0.05, x, h + 0.72, z, 0x2a2d33);
}

export function buildBarrel(b, x, y, z, color = 0x7a4b2a) {
  b.cyl('wood', 0.34, 0.3, 0.9, x, y + 0.45, z, color, { seg: 14 });
  b.cyl('metal', 0.355, 0.355, 0.06, x, y + 0.2, z, 0x3a3a40, { seg: 14 });
  b.cyl('metal', 0.355, 0.355, 0.06, x, y + 0.72, z, 0x3a3a40, { seg: 14 });
}
export function buildCrate(b, x, y, z, s = 0.8, ry = 0, color = 0xa77446) {
  b.box('wood', s, s, s, x, y + s / 2, z, color, { ry });
  const t = 0.06;
  const cs = Math.cos(ry), sn = Math.sin(ry);
  for (const [ox, oz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const lx = ox * (s / 2 - 0.02), lz = oz * (s / 2 - 0.02);
    b.box('wood', t, s + 0.02, t, x + lx * cs + lz * sn, y + s / 2, z - lx * sn + lz * cs, 0x6e4a2b, { ry });
  }
  b.box('wood', s + 0.02, t, s + 0.02, x, y + s - 0.03, z, 0x6e4a2b, { ry });
}

export function buildWoodpile(b, x, z, ry = 0) {
  const cs = Math.cos(ry), sn = Math.sin(ry);
  for (let row = 0; row < 4; row++) for (let i = 0; i < 6 - row; i++) {
    const lx = (i - (5 - row) / 2) * 0.27, ly = 0.13 + row * 0.23;
    b.cyl('flat', 0.12, 0.12, 1.1, x + lx * cs, ly, z - lx * sn, (i + row) % 2 ? 0x8a5a34 : 0x7a4c2a, { rx: Math.PI / 2, ry, seg: 8 });
    b.cyl('flat', 0.1, 0.1, 1.11, x + lx * cs, ly, z - lx * sn, 0xd9b27c, { rx: Math.PI / 2, ry, seg: 8 });
  }
}

export function buildFence(b, x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 1.4));
  const a = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    b.box('wood', 0.12, 1.2, 0.12, x, 0.6, z, 0x7b5534, { ry: a + (i % 3) * 0.08 });
  }
  b.box('wood', 0.06, 0.12, len, (x0 + x1) / 2, 0.85, (z0 + z1) / 2, 0x8a6240, { ry: a });
  b.box('wood', 0.06, 0.12, len, (x0 + x1) / 2, 0.45, (z0 + z1) / 2, 0x8a6240, { ry: a, rx: 0.03 });
}

// cute surface snowman (landmark near hideout)
export function buildSnowman(b, x, y, z) {
  b.sphere('snow', 0.7, x, y + 0.6, z, 0xf4f8ff, { seg: 18, segv: 12 });
  b.sphere('snow', 0.5, x, y + 1.55, z, 0xf4f8ff, { seg: 18, segv: 12 });
  b.sphere('snow', 0.36, x, y + 2.25, z, 0xf4f8ff, { seg: 18, segv: 12 });
  b.cyl('flat', 0.02, 0.06, 0.35, x, y + 2.25, z + 0.45, 0xff7b1c, { rx: Math.PI / 2, seg: 8 });
  b.sphere('flat', 0.045, x - 0.12, y + 2.36, z + 0.31, 0x111111);
  b.sphere('flat', 0.045, x + 0.12, y + 2.36, z + 0.31, 0x111111);
  b.cyl('fabric', 0.38, 0.4, 0.14, x, y + 1.92, z, 0xc0392b, { seg: 16 });
  b.cyl('flat', 0.22, 0.26, 0.3, x, y + 2.6, z, 0x222428, { seg: 14 });
  b.cyl('flat', 0.36, 0.36, 0.04, x, y + 2.46, z, 0x222428, { seg: 14 });
  b.cyl('flat', 0.03, 0.03, 1.0, x + 0.6, y + 1.6, z, 0x6b4a2f, { rz: 1.0, seg: 5 });
  b.cyl('flat', 0.03, 0.03, 1.0, x - 0.6, y + 1.6, z, 0x6b4a2f, { rz: -1.0, seg: 5 });
}

// lattice radio mast with blinking light (landmark)
export function buildRadioMast(b, x, z, h = 13) {
  const w = 0.7;
  for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.cyl('metal', 0.05, 0.05, h, x + ox * w / 2, h / 2, z + oz * w / 2, 0xb8bcc4, { seg: 5 });
  for (let y = 1; y < h; y += 1.2) {
    b.box('metal', w, 0.04, 0.04, x, y, z - w / 2, 0xc84a3a); b.box('metal', w, 0.04, 0.04, x, y, z + w / 2, 0xc84a3a);
    b.box('metal', 0.04, 0.04, w, x - w / 2, y + 0.6, z, 0xd8d8d8); b.box('metal', 0.04, 0.04, w, x + w / 2, y + 0.6, z, 0xd8d8d8);
  }
  b.cyl('metal', 0.03, 0.03, 2.2, x, h + 1.1, z, 0xdddddd, { seg: 5 });
}

// windsock pole (helipad landmark)
export function buildWindsock(b, x, z, h = 7) {
  b.cyl('metal', 0.06, 0.08, h, x, h / 2, z, 0xdddddd, { seg: 8 });
  for (let i = 0; i < 4; i++) {
    b.cyl('fabric', 0.32 - i * 0.05, 0.27 - i * 0.05, 0.45, x + 0.3 + i * 0.44, h - 0.15 - i * 0.04, z, i % 2 ? 0xffffff : 0xff6a1a, { rz: Math.PI / 2 + 0.1, seg: 12, open: true });
  }
}

// ---------- Rescue helicopter ----------
export function buildHelicopter() {
  const b = new MeshBuilder();
  const red = 0xd8382f, white = 0xf3f3f3, dark = 0x2a2e36;
  b.box('plastic', 2.2, 1.9, 4.2, 0, 1.4, 0, red, { round: 0.85, seg: 4 });
  b.box('plastic', 2.0, 1.0, 2.6, 0, 1.0, 0.4, white, { round: 0.45, seg: 3 });
  b.sphere('glass', 1.0, 0, 1.75, 1.75, 0xffffff, { sx: 1.05, sy: 0.8, sz: 0.9, seg: 20, segv: 12 });
  b.box('plastic', 0.5, 0.55, 4.2, 0, 1.75, -3.6, red, { round: 0.2 });
  b.box('plastic', 0.12, 1.3, 0.7, 0, 2.3, -5.4, red, { round: 0.05 });
  b.box('plastic', 1.5, 0.1, 0.45, 0, 1.75, -5.2, white, { round: 0.04 });
  b.cyl('metal', 0.18, 0.18, 0.6, 0, 2.6, 0, dark, { seg: 10 });
  for (const s of [-1, 1]) {
    b.cyl('metal', 0.07, 0.07, 4.2, s * 1.05, 0.06, 0, dark, { rx: Math.PI / 2, seg: 8 });
    b.cyl('metal', 0.05, 0.05, 0.75, s * 0.95, 0.38, 1.2, dark, { rz: s * 0.25, seg: 6 });
    b.cyl('metal', 0.05, 0.05, 0.75, s * 0.95, 0.38, -1.2, dark, { rz: s * 0.25, seg: 6 });
  }
  // stripe + cross
  b.box('plastic', 2.24, 0.25, 2.0, 0, 1.6, -0.4, white, { round: 0.1 });
  b.box('flat', 0.02, 0.5, 0.15, 1.11, 1.6, -0.4, red); b.box('flat', 0.02, 0.15, 0.5, 1.11, 1.6, -0.4, red);
  b.box('flat', 0.02, 0.5, 0.15, -1.11, 1.6, -0.4, red); b.box('flat', 0.02, 0.15, 0.5, -1.11, 1.6, -0.4, red);
  const body = b.build({ cast: true });
  const g = new THREE.Group(); g.add(body);
  const rb = new MeshBuilder();
  rb.box('metal', 10.5, 0.05, 0.35, 0, 0, 0, dark); rb.box('metal', 0.35, 0.05, 10.5, 0, 0, 0, dark);
  const rotor = rb.build(); rotor.position.y = 2.95; g.add(rotor);
  const tb = new MeshBuilder();
  tb.box('metal', 0.05, 1.6, 0.18, 0, 0, 0, dark); tb.box('metal', 0.05, 0.18, 1.6, 0, 0, 0, dark);
  const tail = tb.build(); tail.position.set(0.12, 2.3, -5.5); g.add(tail);
  // rope ladder
  const lb = new MeshBuilder();
  for (const s of [-0.25, 0.25]) lb.cyl('flat', 0.025, 0.025, 4, s, -2, 0, 0xdcc9a0, { seg: 5 });
  for (let i = 0; i < 9; i++) lb.box('wood', 0.55, 0.05, 0.08, 0, -0.2 - i * 0.45, 0, 0x8a5a34);
  const ladder = lb.build(); ladder.position.set(1.15, 0.6, 0.2); ladder.visible = false; g.add(ladder);
  g.userData = { rotor, tail, ladder };
  return g;
}
