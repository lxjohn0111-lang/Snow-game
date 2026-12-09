// Diggable snow volume: density grid + chunked Surface-Nets meshing with baked snow-occlusion colours.
import * as THREE from 'three';

export const CELL = 0.5;
const ISO = 128;
const K = 256; // density units per metre (signed-distance scale)
const CH = 16; // chunk size in cells (x,z)

export class Snow {
  constructor(sizeX, sizeY, sizeZ) {
    this.NX = Math.round(sizeX / CELL); this.NY = Math.round(sizeY / CELL); this.NZ = Math.round(sizeZ / CELL);
    this.SX = this.NX + 1; this.SY = this.NY + 1; this.SZ = this.NZ + 1;
    this.sizeX = sizeX; this.sizeY = sizeY; this.sizeZ = sizeZ;
    this.d = new Uint8Array(this.SX * this.SY * this.SZ);
    this.CX = Math.ceil(this.NX / CH); this.CZ = Math.ceil(this.NZ / CH);
    this.chunks = [];
    this.group = new THREE.Group();
    this.group.name = 'snow';
    this.material = makeSnowMaterial();
    for (let cz = 0; cz < this.CZ; cz++) for (let cx = 0; cx < this.CX; cx++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      mesh.userData.snow = true;
      this.group.add(mesh);
      this.chunks.push({ cx, cz, mesh, dirty: true });
    }
    // scratch buffers for meshing
    const vw = CH + 1;
    this._vmap = new Int32Array(vw * this.NY * vw);
    this.opCount = 0;
  }
  idx(i, j, k) { return (k * this.SY + j) * this.SX + i; }

  // Fill densities from a function f(x,y,z) -> density (0..255)
  fill(fn) {
    const { SX, SY, SZ, d } = this;
    let n = 0;
    for (let k = 0; k < SZ; k++) for (let j = 0; j < SY; j++) for (let i = 0; i < SX; i++) {
      d[n++] = fn(i * CELL, j * CELL, k * CELL);
    }
  }
  // Fill by heightfield (fast path). hfn(x,z) -> snow height in metres
  fillHeight(hfn) {
    const { SX, SY, SZ, d } = this;
    for (let k = 0; k < SZ; k++) for (let i = 0; i < SX; i++) {
      const h = hfn(i * CELL, k * CELL);
      for (let j = 0; j < SY; j++) {
        let v = ISO + (h - j * CELL) * K;
        if (j === this.NY) v = 0;
        d[(k * SY + j) * SX + i] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }

  sample(x, y, z) {
    if (y < 0) return 255;
    let fx = x / CELL, fy = y / CELL, fz = z / CELL;
    if (fy >= this.NY) return 0;
    if (fx < 0) fx = 0; else if (fx > this.NX - 1e-4) fx = this.NX - 1e-4;
    if (fz < 0) fz = 0; else if (fz > this.NZ - 1e-4) fz = this.NZ - 1e-4;
    const i = fx | 0, j = fy | 0, k = fz | 0;
    const tx = fx - i, ty = fy - j, tz = fz - k;
    const SX = this.SX, SXY = this.SX * this.SY, d = this.d;
    const b = (k * this.SY + j) * SX + i;
    const c000 = d[b], c100 = d[b + 1], c010 = d[b + SX], c110 = d[b + SX + 1];
    const c001 = d[b + SXY], c101 = d[b + SXY + 1], c011 = d[b + SXY + SX], c111 = d[b + SXY + SX + 1];
    const x00 = c000 + (c100 - c000) * tx, x10 = c010 + (c110 - c010) * tx;
    const x01 = c001 + (c101 - c001) * tx, x11 = c011 + (c111 - c011) * tx;
    const y0 = x00 + (x10 - x00) * ty, y1 = x01 + (x11 - x01) * ty;
    return y0 + (y1 - y0) * tz;
  }
  // signed distance approximation (metres, positive in air)
  sdf(x, y, z) { return (ISO - this.sample(x, y, z)) / K; }
  solid(x, y, z) { return this.sample(x, y, z) >= ISO; }
  gradient(x, y, z, out) {
    const e = 0.18;
    out.x = this.sample(x + e, y, z) - this.sample(x - e, y, z);
    out.y = this.sample(x, y + e, z) - this.sample(x, y - e, z);
    out.z = this.sample(x, y, z + e) - this.sample(x, y, z - e);
    return out;
  }
  inBounds(x, z, margin = 0) { return x >= margin && z >= margin && x <= this.sizeX - margin && z <= this.sizeZ - margin; }

  // Highest snow surface y at x,z (0 if no snow)
  surfaceY(x, z) {
    if (!this.inBounds(x, z)) return 0;
    const i = Math.round(x / CELL), k = Math.round(z / CELL);
    for (let j = this.NY; j >= 0; j--) {
      const v = this.d[this.idx(i, j, k)];
      if (v >= ISO) {
        const above = j < this.NY ? this.d[this.idx(i, j + 1, k)] : 0;
        const t = (v - ISO) / Math.max(1, v - above);
        return (j + Math.min(1, t)) * CELL;
      }
    }
    return 0;
  }
  // Is there snow overhead (sheltered from wind)? returns 0..1 cover amount
  coverAbove(x, y, z) {
    if (!this.inBounds(x, z)) return 0;
    let cover = 0;
    const offs = [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]];
    for (const [ox, oz] of offs) {
      const i = Math.round((x + ox) / CELL), k = Math.round((z + oz) / CELL);
      if (i < 0 || k < 0 || i > this.NX || k > this.NZ) continue;
      const j0 = Math.max(0, Math.ceil((y + 0.2) / CELL));
      for (let j = j0; j <= this.NY; j++) if (this.d[this.idx(i, j, k)] >= ISO) { cover++; break; }
    }
    return cover / offs.length;
  }

  // Carve a sphere (SDF min) – commutative & idempotent, ideal for netcode
  carve(cx, cy, cz, r) { return this._sphereOp(cx, cy, cz, r, -1); }
  add(cx, cy, cz, r) { return this._sphereOp(cx, cy, cz, r, 1); }
  _sphereOp(cx, cy, cz, r, sign) {
    const pad = r + 0.6;
    const i0 = Math.max(0, Math.floor((cx - pad) / CELL)), i1 = Math.min(this.NX, Math.ceil((cx + pad) / CELL));
    const j0 = Math.max(0, Math.floor((cy - pad) / CELL)), j1 = Math.min(this.NY - 1, Math.ceil((cy + pad) / CELL));
    const k0 = Math.max(0, Math.floor((cz - pad) / CELL)), k1 = Math.min(this.NZ, Math.ceil((cz + pad) / CELL));
    let removed = 0;
    const d = this.d;
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i * CELL - cx, dy = j * CELL - cy, dz = k * CELL - cz;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const n = (k * this.SY + j) * this.SX + i;
      const old = d[n];
      if (sign < 0) {
        let v = ISO + (dist - r) * K;
        if (j === 0 && v < ISO + 60) v = Math.min(v, ISO - 40); // digging down to the ground clears it properly, no thin crust left
        if (v < old) { v = v < 0 ? 0 : v; removed += old - v; d[n] = v; }
      } else {
        let v = ISO + (r - dist) * K;
        if (v > old) { v = v > 255 ? 255 : v; removed += v - old; d[n] = v; }
      }
    }
    if (removed > 0) { this.markDirty(i0, i1, k0, k1); this.opCount++; }
    return removed / 255 * CELL * CELL * CELL; // approx volume changed (m^3)
  }
  // Carve an axis-aligned box (used at generation for building interiors)
  carveBox(x0, y0, z0, x1, y1, z1, soft = 0.0) {
    const i0 = Math.max(0, Math.floor((x0 - 1) / CELL)), i1 = Math.min(this.NX, Math.ceil((x1 + 1) / CELL));
    const j0 = Math.max(0, Math.floor((y0 - 1) / CELL)), j1 = Math.min(this.NY, Math.ceil((y1 + 1) / CELL));
    const k0 = Math.max(0, Math.floor((z0 - 1) / CELL)), k1 = Math.min(this.NZ, Math.ceil((z1 + 1) / CELL));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const qx = Math.abs(i * CELL - cx) - hx, qy = Math.abs(j * CELL - cy) - hy, qz = Math.abs(k * CELL - cz) - hz;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      const sd = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - soft;
      const n = this.idx(i, j, k);
      let v = ISO + sd * K;
      if (v < this.d[n]) this.d[n] = v < 0 ? 0 : v;
    }
    this.markDirty(i0, i1, k0, k1);
  }

  markDirty(i0, i1, k0, k1) {
    const c0 = Math.max(0, Math.floor((i0 - 1) / CH)), c1 = Math.min(this.CX - 1, Math.floor((i1 + 1) / CH));
    const d0 = Math.max(0, Math.floor((k0 - 1) / CH)), d1 = Math.min(this.CZ - 1, Math.floor((k1 + 1) / CH));
    for (let cz = d0; cz <= d1; cz++) for (let cx = c0; cx <= c1; cx++) this.chunks[cz * this.CX + cx].dirty = true;
  }

  // Ray march: returns {x,y,z,dist} of first snow hit or null
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let t = 0, step = 0.06;
    let prev = this.sample(ox, oy, oz);
    if (prev >= ISO) return { x: ox, y: oy, z: oz, dist: 0 };
    while (t < maxDist) {
      t += step;
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (y < 0) return null;
      const v = this.sample(x, y, z);
      if (v >= ISO) {
        const f = (ISO - prev) / Math.max(1e-3, v - prev);
        const tt = t - step + step * f;
        return { x: ox + dx * tt, y: oy + dy * tt, z: oz + dz * tt, dist: tt };
      }
      prev = v;
    }
    return null;
  }

  // Rebuild up to `budget` dirty chunks, nearest to (px,pz) first
  update(px, pz, budget = 4) {
    let built = 0;
    const list = [];
    for (const c of this.chunks) if (c.dirty) list.push(c);
    if (!list.length) return 0;
    if (list.length > budget) {
      const s = CH * CELL;
      list.sort((a, b) => {
        const ax = (a.cx + 0.5) * s - px, az = (a.cz + 0.5) * s - pz, bx = (b.cx + 0.5) * s - px, bz = (b.cz + 0.5) * s - pz;
        return (ax * ax + az * az) - (bx * bx + bz * bz);
      });
    }
    for (const c of list) {
      if (built >= budget) break;
      this.buildChunk(c); built++;
    }
    return built;
  }
  buildAll(onProgress) {
    let n = 0;
    for (const c of this.chunks) { this.buildChunk(c); n++; if (onProgress) onProgress(n / this.chunks.length); }
  }

  buildChunk(c) {
    c.dirty = false;
    const { NX, NY, NZ, SX, SY, d } = this;
    const x0 = c.cx * CH, x1 = Math.min(NX, x0 + CH), z0 = c.cz * CH, z1 = Math.min(NZ, z0 + CH);
    const bx0 = Math.max(0, x0 - 1), bz0 = Math.max(0, z0 - 1);
    const vw = CH + 1;
    const vmap = this._vmap; vmap.fill(-1);
    const pos = [], nor = [], col = [], ind = [];
    const SXY = SX * SY;
    const g = { x: 0, y: 0, z: 0 };
    let vc = 0;
    // corner offsets
    const co = [0, 1, SX, SX + 1, SXY, SXY + 1, SXY + SX, SXY + SX + 1];
    const cxo = [0, 1, 0, 1, 0, 1, 0, 1], cyo = [0, 0, 1, 1, 0, 0, 1, 1], czo = [0, 0, 0, 0, 1, 1, 1, 1];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const dv = new Float32Array(8);
    for (let k = bz0; k < z1; k++) for (let j = 0; j < NY; j++) for (let i = bx0; i < x1; i++) {
      const base = (k * SY + j) * SX + i;
      let mask = 0;
      for (let q = 0; q < 8; q++) { const v = d[base + co[q]]; dv[q] = v; if (v >= ISO) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (let e = 0; e < 12; e++) {
        const a = edges[e][0], b = edges[e][1];
        const ia = (mask >> a) & 1, ib = (mask >> b) & 1;
        if (ia === ib) continue;
        const t = (ISO - dv[a]) / (dv[b] - dv[a]);
        sx += cxo[a] + (cxo[b] - cxo[a]) * t; sy += cyo[a] + (cyo[b] - cyo[a]) * t; sz += czo[a] + (czo[b] - czo[a]) * t; cnt++;
      }
      const px = (i + sx / cnt) * CELL, pz = (k + sz / cnt) * CELL;
      let py = (j + sy / cnt) * CELL;
      if (py < 0.07) py = -0.04; // a skin of snow lying on the ground would flicker against it (z-fighting): tuck it under
      vmap[((k - bz0) * NY + j) * vw + (i - bx0)] = vc++;
      pos.push(px, py, pz);
      this.gradient(px, py, pz, g);
      let l = Math.hypot(g.x, g.y, g.z) || 1;
      nor.push(-g.x / l, -g.y / l, -g.z / l);
      // snow occlusion tint: how buried is this point?
      let occ = 0;
      const r = 1.1;
      occ += this.sample(px + r, py, pz) + this.sample(px - r, py, pz) + this.sample(px, py, pz + r) + this.sample(px, py, pz - r);
      occ += this.sample(px, py + r, pz) * 1.6 + this.sample(px, py + 2.2, pz) * 1.4 + this.sample(px, py - r, pz) * 0.3;
      occ += this.sample(px + r * 0.7, py + r * 0.7, pz + r * 0.7) + this.sample(px - r * 0.7, py + r * 0.7, pz - r * 0.7);
      occ /= 255 * 9.3;
      const depth = Math.min(1, Math.max(0, (this.surfaceYFast(i, k) - py) / 4));
      let o = Math.min(1, occ * 1.25 + depth * 0.35);
      const sparkle = ((i * 73856093 ^ j * 19349663 ^ k * 83492791) & 255) / 255;
      const w = 0.9 + sparkle * 0.03;
      col.push(w - o * 0.45, w + 0.02 - o * 0.33, 0.98 - o * 0.16);
    }
    const V = (ii, jj, kk) => {
      if (ii < bx0 || kk < bz0 || ii >= x1 || kk >= z1 || jj < 0 || jj >= NY) return -1;
      return vmap[((kk - bz0) * NY + jj) * vw + (ii - bx0)];
    };
    const quad = (a, b, cc, dd, flip) => {
      if (a < 0 || b < 0 || cc < 0 || dd < 0) return;
      if (!flip) ind.push(a, b, cc, a, cc, dd); else ind.push(a, cc, b, a, dd, cc);
    };
    for (let k = z0; k < z1; k++) for (let j = 0; j < NY; j++) for (let i = x0; i < x1; i++) {
      const n = (k * SY + j) * SX + i;
      const inA = d[n] >= ISO;
      // x-edge
      if (i < NX && j > 0 && k > 0) {
        const inB = d[n + 1] >= ISO;
        if (inA !== inB) quad(V(i, j - 1, k - 1), V(i, j, k - 1), V(i, j, k), V(i, j - 1, k), !inA);
      }
      // y-edge
      if (j < NY && i > 0 && k > 0) {
        const inB = d[n + SX] >= ISO;
        if (inA !== inB) quad(V(i - 1, j, k - 1), V(i - 1, j, k), V(i, j, k), V(i, j, k - 1), !inA);
      }
      // z-edge
      if (k < NZ && i > 0 && j > 0) {
        const inB = d[n + SXY] >= ISO;
        if (inA !== inB) quad(V(i - 1, j - 1, k), V(i, j - 1, k), V(i, j, k), V(i - 1, j, k), !inA);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(vc > 65535 ? new THREE.Uint32BufferAttribute(ind, 1) : new THREE.Uint16BufferAttribute(ind, 1));
    geo.computeBoundingSphere();
    c.mesh.geometry.dispose();
    c.mesh.geometry = geo;
    c.mesh.visible = ind.length > 0;
  }
  surfaceYFast(i, k) {
    for (let j = this.NY; j >= 0; j--) if (this.d[(k * this.SY + j) * this.SX + i] >= ISO) return (j + 0.5) * CELL;
    return 0;
  }

  // serialise / deserialise full field (for late joiners) – RLE compressed
  serialize() {
    const d = this.d, out = [];
    let i = 0;
    while (i < d.length) {
      const v = d[i]; let run = 1;
      while (i + run < d.length && d[i + run] === v && run < 65535) run++;
      out.push(v, run & 255, run >> 8);
      i += run;
    }
    return new Uint8Array(out);
  }
  deserialize(bytes) {
    let p = 0;
    for (let i = 0; i < bytes.length; i += 3) {
      const v = bytes[i], run = bytes[i + 1] | (bytes[i + 2] << 8);
      this.d.fill(v, p, p + run); p += run;
    }
    for (const c of this.chunks) c.dirty = true;
  }
}

export const SNOW_GLOW = { value: 1 };
function makeSnowMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0, color: 0xffffff });
  // subtle procedural sparkle + micro-variation so flat snow doesn't look like plastic
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWPos;
      float h3(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float nn = n3(vWPos*1.7)*0.6 + n3(vWPos*5.3)*0.4;
        diffuseColor.rgb *= 0.93 + nn*0.11;
        float icy = clamp((vColor.b - vColor.r) * 2.4, 0.0, 1.0);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sp = h3(floor(vWPos*22.0));
        float vd = max(0.0, dot(normalize(vNormal), normalize(-vViewPosition)));
        totalEmissiveRadiance += vec3(0.9,0.95,1.0) * step(0.985, sp) * smoothstep(0.3,0.9,vd) * 0.55 * uSnowGlow;
        totalEmissiveRadiance += vec3(0.20,0.34,0.62) * icy * icy * uSnowGlow * 0.55;`);
    sh.uniforms.uSnowGlow = SNOW_GLOW;
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vWPos;', 'varying vec3 vWPos; uniform float uSnowGlow;');
  };
  return m;
}
