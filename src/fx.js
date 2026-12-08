// Visual effects: flying snow chunks, puffs (smoke/steam/sparkles/frost), fires & a pooled point-light rig.
import * as THREE from 'three';
import { FireFX } from './world/props.js';
import { dotTex } from './world/textures.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();

export class FX {
  constructor(scene) {
    this.scene = scene;
    // ---- snow chunks (instanced) ----
    const N = 500;
    this.chunkN = N;
    this.chunks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, emissive: 0x9fb8d8, emissiveIntensity: 0.35, flatShading: true }), N);
    this.chunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chunks.frustumCulled = false; this.chunks.castShadow = false;
    this.chunkData = Array.from({ length: N }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, rx: 0, ry: 0 }));
    this.chunkI = 0;
    for (let i = 0; i < N; i++) { _m.makeScale(0, 0, 0); this.chunks.setMatrixAt(i, _m); }
    scene.add(this.chunks);
    // ---- puffs (points) ----
    const P = 900; this.puffN = P;
    const geo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(P * 3); this.pCol = new Float32Array(P * 3); this.pSize = new Float32Array(P); this.pAlpha = new Float32Array(P);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.puffMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexColors: true,
      uniforms: { uMap: { value: dotTex() }, uPR: { value: 1 } },
      vertexShader: `attribute float size; attribute float alpha; varying float vA; varying vec3 vC; uniform float uPR;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = size*uPR*(420.0/max(-mv.z,0.1)); }`,
      fragmentShader: `uniform sampler2D uMap; varying float vA; varying vec3 vC; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); float a = t.a*vA; if(a<0.01) discard; gl_FragColor = vec4(vC, a); }`,
    });
    this.puffs = new THREE.Points(geo, this.puffMat); this.puffs.frustumCulled = false; this.puffs.renderOrder = 5;
    scene.add(this.puffs);
    this.puffData = Array.from({ length: P }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.2, s1: 0.5, a: 1, g: 0, r: 1, gg: 1, b: 1, add: false }));
    this.puffI = 0;
    // additive sparkle layer (fire sparks, magic sparkles)
    this.addMat = this.puffMat.clone(); this.addMat.blending = THREE.AdditiveBlending;
    const geo2 = geo.clone();
    this.sPos = geo2.attributes.position.array; this.sCol = geo2.attributes.color.array; this.sSize = geo2.attributes.size.array; this.sAlpha = geo2.attributes.alpha.array;
    this.sparks = new THREE.Points(geo2, this.addMat); this.sparks.frustumCulled = false; this.sparks.renderOrder = 6;
    scene.add(this.sparks);
    this.sparkData = Array.from({ length: P }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.1, s1: 0.1, a: 1, g: 0, r: 1, gg: 1, b: 1 }));
    this.sparkI = 0;
    // ---- fires ----
    this.fires = new Map(); // fire id -> FireFX
    // ---- point light pool ----
    this.lights = [];
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffa050, 0, 9, 1.6); l.castShadow = false; scene.add(l); this.lights.push(l); }
    this.extraLights = []; // transient {x,y,z,color,intensity,dist}
  }
  // ---------- spawners ----------
  snowBurst(x, y, z, nx, ny, nz, n = 14, power = 1) {
    for (let i = 0; i < n; i++) {
      const d = this.chunkData[this.chunkI]; this.chunkI = (this.chunkI + 1) % this.chunkN;
      d.life = 0.9 + Math.random() * 0.6; d.x = x + (Math.random() - 0.5) * 0.3; d.y = y + (Math.random() - 0.5) * 0.3; d.z = z + (Math.random() - 0.5) * 0.3;
      const sp = (1.5 + Math.random() * 2.5) * power;
      d.vx = nx * sp + (Math.random() - 0.5) * 2.2; d.vy = ny * sp + 1.5 + Math.random() * 2.5; d.vz = nz * sp + (Math.random() - 0.5) * 2.2;
      d.s = 0.5 + Math.random() * 1.3; d.rx = Math.random() * 6; d.ry = Math.random() * 6;
    }
    for (let i = 0; i < n / 2; i++) this.puff(x, y, z, { vx: (Math.random() - 0.5) * 1.5, vy: Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.5, life: 0.6 + Math.random() * 0.5, s0: 0.15, s1: 0.6, a: 0.7, col: [1, 1, 1], g: -0.5 });
  }
  puff(x, y, z, o = {}) {
    const d = this.puffData[this.puffI]; this.puffI = (this.puffI + 1) % this.puffN;
    d.life = d.max = o.life || 1; d.x = x; d.y = y; d.z = z; d.vx = o.vx || 0; d.vy = o.vy || 0; d.vz = o.vz || 0;
    d.s0 = o.s0 ?? 0.2; d.s1 = o.s1 ?? 0.6; d.a = o.a ?? 0.8; d.g = o.g || 0; const c = o.col || [1, 1, 1]; d.r = c[0]; d.gg = c[1]; d.b = c[2];
  }
  spark(x, y, z, o = {}) {
    const d = this.sparkData[this.sparkI]; this.sparkI = (this.sparkI + 1) % this.puffN;
    d.life = d.max = o.life || 0.6; d.x = x; d.y = y; d.z = z; d.vx = o.vx || 0; d.vy = o.vy || 0; d.vz = o.vz || 0;
    d.s0 = o.s0 ?? 0.08; d.s1 = o.s1 ?? 0.02; d.a = o.a ?? 1; d.g = o.g ?? 0; const c = o.col || [1, 0.7, 0.3]; d.r = c[0]; d.gg = c[1]; d.b = c[2];
  }
  sparkle(x, y, z, n = 20, col = [1, 0.9, 0.4]) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.5; this.spark(x, y, z, { vx: Math.cos(a) * r, vy: 1 + Math.random() * 2, vz: Math.sin(a) * r, life: 0.7 + Math.random() * 0.6, s0: 0.14, s1: 0.01, col, g: -2 }); }
  }
  steam(x, y, z, n = 6) { for (let i = 0; i < n; i++) this.puff(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, { vy: 0.6 + Math.random() * 0.6, vx: (Math.random() - 0.5) * 0.3, vz: (Math.random() - 0.5) * 0.3, life: 1.2, s0: 0.15, s1: 0.7, a: 0.5, col: [0.95, 0.97, 1] }); }
  flame(x, y, z, dx, dy, dz, n = 3) {
    for (let i = 0; i < n; i++) {
      const sp = 5 + Math.random() * 2;
      this.spark(x, y, z, { vx: dx * sp + (Math.random() - 0.5) * 0.8, vy: dy * sp + (Math.random() - 0.5) * 0.8 + 0.3, vz: dz * sp + (Math.random() - 0.5) * 0.8, life: 0.35 + Math.random() * 0.15, s0: 0.12, s1: 0.45, col: Math.random() < 0.5 ? [1, 0.55, 0.15] : [1, 0.8, 0.3] });
    }
  }
  breath(x, y, z, dx, dz) { this.puff(x + dx * 0.25, y - 0.1, z + dz * 0.25, { vx: dx * 0.5, vy: 0.15, vz: dz * 0.5, life: 0.9, s0: 0.05, s1: 0.28, a: 0.35, col: [1, 1, 1] }); }
  light(x, y, z, color = 0xffa050, intensity = 3, dist = 8) { this.extraLights.push({ x, y, z, color, intensity, dist, prio: 2 }); }

  // ---------- fires ----------
  syncFire(f) {
    let fx = this.fires.get(f.id);
    if (f.lit && !fx) {
      fx = new FireFX(f.kind === 'stove' ? 0.42 : f.kind === 'beacon' ? 0.7 : f.kind === 'bonfire' ? 1.5 : 1);
      fx.group.position.set(f.x, f.y, f.z);
      this.scene.add(fx.group); this.fires.set(f.id, fx);
      for (let i = 0; i < 16; i++) this.spark(f.x, f.y + 0.3, f.z, { vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 3, life: 0.8, g: -4 });
    } else if (!f.lit && fx) {
      this.scene.remove(fx.group); this.fires.delete(f.id);
      this.steam(f.x, f.y + 0.2, f.z, 10);
    }
  }
  // ---------- per frame ----------
  update(dt, time, cam, world, lampSources) {
    // chunks
    const cd = this.chunkData;
    for (let i = 0; i < this.chunkN; i++) {
      const d = cd[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      d.vy -= 14 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (world && world.snow.solid(d.x, d.y, d.z)) { d.vy = Math.abs(d.vy) * 0.25; d.vx *= 0.5; d.vz *= 0.5; d.life = Math.min(d.life, 0.3); }
      if (d.y < 0.05) { d.y = 0.05; d.vy = 0; d.vx *= 0.8; d.vz *= 0.8; }
      const sc = d.life > 0 ? d.s * Math.min(1, d.life * 3) : 0;
      _p.set(d.x, d.y, d.z); _q.setFromEuler(_e.set(d.rx + d.life * 5, d.ry + d.life * 3, 0)); _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s); this.chunks.setMatrixAt(i, _m);
    }
    this.chunks.instanceMatrix.needsUpdate = true;
    // puffs
    this._updPoints(dt, this.puffData, this.pPos, this.pCol, this.pSize, this.pAlpha, this.puffs);
    this._updPoints(dt, this.sparkData, this.sPos, this.sCol, this.sSize, this.sAlpha, this.sparks);
    // fires
    for (const [id, fx] of this.fires) {
      const f = world.fires[id];
      fx.intensity = Math.min(1, 0.35 + f.fuel / 90);
      const dx = f.x - cam.position.x, dz = f.z - cam.position.z;
      if (dx * dx + dz * dz < 70 * 70) fx.update(dt, time);
      if (Math.random() < dt * 3 && f.kind !== 'stove') this.puff(f.x + (Math.random() - 0.5) * 0.3, f.y + 1.2 * fx.scale, f.z, { vy: 1.2, vx: (Math.random() - 0.5) * 0.4, life: 2.5, s0: 0.3, s1: 1.6, a: 0.25, col: [0.45, 0.45, 0.5] });
    }
    // chimney smoke for lit stoves
    if (world) for (const b of world.buildings) {
      if (b.stove == null || !b.chimney) continue;
      const f = world.fires[b.stove]; if (!f || !f.lit) continue;
      if (Math.random() < dt * 4) this.puff(b.chimney[0] + (Math.random() - 0.5) * 0.2, b.chimney[2], b.chimney[1] + (Math.random() - 0.5) * 0.2, { vy: 1.4, vx: 0.4 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.3, life: 3.5, s0: 0.4, s1: 2.4, a: 0.38, col: [0.78, 0.8, 0.84] });
    }
    // light pool: candidates = lit fires + lamps + extras, nearest to camera
    const cands = [];
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    for (const [id, fx] of this.fires) {
      const f = world.fires[id];
      const d2 = (f.x - cx) ** 2 + (f.y - cy) ** 2 + (f.z - cz) ** 2;
      const flick = 0.85 + Math.sin(time * 11 + id) * 0.08 + Math.sin(time * 23 + id * 3) * 0.07;
      const base = f.kind === 'bonfire' ? 9 : f.kind === 'stove' ? 3.2 : f.kind === 'beacon' ? 5 : 5;
      cands.push({ x: f.x, y: f.y + (f.kind === 'stove' ? 0.4 : 0.8), z: f.z, color: 0xff9a45, intensity: base * flick * fx.intensity, dist: f.kind === 'bonfire' ? 16 : f.kind === 'stove' ? 7 : 10, d2: d2 * 0.7 });
    }
    if (lampSources) for (const l of lampSources) {
      const d2 = (l.x - cx) ** 2 + (l.y - cy) ** 2 + (l.z - cz) ** 2;
      if (d2 < 400) cands.push({ x: l.x, y: l.y, z: l.z, color: 0xffd9a0, intensity: l.street ? 3 : 2.0, dist: l.street ? 10 : 6.5, d2: d2 * (l.street ? 1.2 : 1) });
    }
    for (const e of this.extraLights) cands.push({ ...e, d2: ((e.x - cx) ** 2 + (e.y - cy) ** 2 + (e.z - cz) ** 2) * 0.3 });
    this.extraLights.length = 0;
    cands.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < this.lights.length; i++) {
      const L = this.lights[i], c = cands[i];
      if (c && c.d2 < 50 * 50) { L.position.set(c.x, c.y, c.z); L.color.setHex(c.color); L.distance = c.dist; L.intensity += (c.intensity - L.intensity) * Math.min(1, dt * 12); }
      else L.intensity = 0;
    }
  }
  _updPoints(dt, data, pos, col, size, alpha, pts) {
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      if (d.life <= 0) { if (alpha[i] !== 0) alpha[i] = 0; continue; }
      d.life -= dt;
      d.vy += d.g * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      d.vx *= 1 - dt * 0.6; d.vz *= 1 - dt * 0.6;
      const t = 1 - Math.max(0, d.life) / d.max;
      pos[i * 3] = d.x; pos[i * 3 + 1] = d.y; pos[i * 3 + 2] = d.z;
      col[i * 3] = d.r; col[i * 3 + 1] = d.gg; col[i * 3 + 2] = d.b;
      size[i] = d.s0 + (d.s1 - d.s0) * t;
      alpha[i] = d.a * Math.min(1, (1 - t) * 2.5) * Math.min(1, t * 8 + 0.3);
    }
    const g = pts.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
  }
  setPixelRatio(pr) { this.puffMat.uniforms.uPR.value = pr; this.addMat.uniforms.uPR.value = pr; }
}
