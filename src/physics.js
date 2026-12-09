// Collision world: axis-aligned boxes (buildings, furniture) + the snow density field.
import * as THREE from 'three';

export class Colliders {
  constructor(cell = 4) { this.cell = cell; this.map = new Map(); this.list = []; this._stamp = 0; }
  add(minx, miny, minz, maxx, maxy, maxz, tag = null) {
    const b = { minx, miny, minz, maxx, maxy, maxz, tag, on: true, _s: 0 };
    this.list.push(b);
    const c = this.cell;
    for (let gx = Math.floor(minx / c); gx <= Math.floor(maxx / c); gx++)
      for (let gz = Math.floor(minz / c); gz <= Math.floor(maxz / c); gz++) {
        const k = gx * 10007 + gz;
        let a = this.map.get(k); if (!a) this.map.set(k, a = []);
        a.push(b);
      }
    return b;
  }
  query(minx, minz, maxx, maxz, out) {
    out.length = 0; const c = this.cell; const s = ++this._stamp;
    for (let gx = Math.floor(minx / c); gx <= Math.floor(maxx / c); gx++)
      for (let gz = Math.floor(minz / c); gz <= Math.floor(maxz / c); gz++) {
        const a = this.map.get(gx * 10007 + gz); if (!a) continue;
        for (const b of a) if (b.on && b._s !== s) { b._s = s; out.push(b); }
      }
    return out;
  }
  // ray vs boxes: returns nearest t or Infinity
  raycast(ox, oy, oz, dx, dy, dz, maxT, filter) {
    const tmp = [];
    const ex = ox + dx * maxT, ez = oz + dz * maxT;
    this.query(Math.min(ox, ex) - 0.1, Math.min(oz, ez) - 0.1, Math.max(ox, ex) + 0.1, Math.max(oz, ez) + 0.1, tmp);
    let best = Infinity, hitBox = null;
    for (const b of tmp) {
      if (filter && !filter(b)) continue;
      const t = rayBox(ox, oy, oz, dx, dy, dz, b);
      if (t >= 0 && t < best && t <= maxT) { best = t; hitBox = b; }
    }
    return { t: best, box: hitBox };
  }
}

export function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -Infinity, tmax = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz], mn = [b.minx, b.miny, b.minz], mx = [b.maxx, b.maxy, b.maxz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return -1; continue; }
    let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return -1;
  }
  if (tmax < 0) return -1;
  return tmin >= 0 ? tmin : 0;
}

const _boxes = [];
const _g = new THREE.Vector3();
// Character capsule = 3 stacked spheres. pos = feet. Mutates pos & vel. Returns grounded flag.
export function moveCharacter(world, pos, vel, dt, radius = 0.3, height = 1.35) {
  const snow = world.snow, cols = world.colliders;
  let grounded = false;
  const dist = Math.hypot(vel.x, vel.y, vel.z) * dt;
  const steps = Math.max(1, Math.ceil(dist / 0.12));
  const sdt = dt / steps;
  const sph = [radius, height * 0.5, height - radius];
  for (let s = 0; s < steps; s++) {
    pos.x += vel.x * sdt; pos.y += vel.y * sdt; pos.z += vel.z * sdt;
    cols.query(pos.x - 1, pos.z - 1, pos.x + 1, pos.z + 1, _boxes);
    for (let it = 0; it < 3; it++) {
      for (let si = 0; si < 3; si++) {
        const cy = pos.y + sph[si];
        // --- snow ---
        if (snow) {
          const sd = snow.sdf(pos.x, cy, pos.z), rs = si === 0 ? radius : radius * 0.85; // slimmer upper body: less snagging in tunnels
          if (sd < rs) {
            snow.gradient(pos.x, cy, pos.z, _g);
            const l = Math.hypot(_g.x, _g.y, _g.z);
            if (l > 1e-3) {
              let nx = -_g.x / l, ny = -_g.y / l, nz = -_g.z / l;
              // bias towards standing on things for the foot sphere
              if (si === 0 && ny > 0.35) { ny = 1; nx *= 0.2; nz *= 0.2; const ll = Math.hypot(nx, ny, nz); nx /= ll; ny /= ll; nz /= ll; }
              const push = Math.min(0.25, rs - sd);
              pos.x += nx * push; pos.y += ny * push; pos.z += nz * push;
              const vn = vel.x * nx + vel.y * ny + vel.z * nz;
              if (vn < 0) { vel.x -= vn * nx; vel.y -= vn * ny; vel.z -= vn * nz; }
              if (ny > 0.55 && si === 0) grounded = true;
              if (ny < -0.5 && vel.y > 0) vel.y = 0;
            }
          }
        }
        // --- boxes ---
        for (const b of _boxes) {
          const qx = Math.max(b.minx, Math.min(pos.x, b.maxx));
          const qy = Math.max(b.miny, Math.min(cy, b.maxy));
          const qz = Math.max(b.minz, Math.min(pos.z, b.maxz));
          let dx = pos.x - qx, dy = cy - qy, dz = pos.z - qz;
          let d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= radius * radius) continue;
          let nx, ny, nz, pen;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d; pen = radius - d;
          } else { // centre inside box: push along smallest axis
            const px1 = pos.x - b.minx, px2 = b.maxx - pos.x, pz1 = pos.z - b.minz, pz2 = b.maxz - pos.z, py2 = b.maxy - cy;
            const m = Math.min(px1, px2, pz1, pz2, py2);
            nx = ny = nz = 0;
            if (m === py2) ny = 1; else if (m === px1) nx = -1; else if (m === px2) nx = 1; else if (m === pz1) nz = -1; else nz = 1;
            pen = m + radius;
          }
          // step up onto low boxes (stairs, porches)
          if (si === 0 && ny < 0.5 && b.maxy - pos.y < 0.38 && b.maxy - pos.y > 0) { pos.y = b.maxy + 0.001; grounded = true; if (vel.y < 0) vel.y = 0; continue; }
          pos.x += nx * pen; pos.y += ny * pen; pos.z += nz * pen;
          const vn = vel.x * nx + vel.y * ny + vel.z * nz;
          if (vn < 0) { vel.x -= vn * nx; vel.y -= vn * ny; vel.z -= vn * nz; }
          if (ny > 0.55 && si === 0) grounded = true;
        }
      }
    }
    if (pos.y < 0) { pos.y = 0; if (vel.y < 0) vel.y = 0; grounded = true; }
  }
  // world bounds
  if (world.bounds) {
    const B = world.bounds;
    if (pos.x < B.minx) { pos.x = B.minx; vel.x = Math.max(0, vel.x); }
    if (pos.x > B.maxx) { pos.x = B.maxx; vel.x = Math.min(0, vel.x); }
    if (pos.z < B.minz) { pos.z = B.minz; vel.z = Math.max(0, vel.z); }
    if (pos.z > B.maxz) { pos.z = B.maxz; vel.z = Math.min(0, vel.z); }
  }
  return grounded;
}

// Is a character standing on something (probe slightly below feet)?
export function probeGround(world, pos, radius = 0.3) {
  if (pos.y <= 0.02) return true;
  if (world.snow && world.snow.sdf(pos.x, pos.y + radius - 0.08, pos.z) < radius) return true;
  world.colliders.query(pos.x - 0.5, pos.z - 0.5, pos.x + 0.5, pos.z + 0.5, _boxes);
  for (const b of _boxes) {
    if (pos.x > b.minx - radius * 0.7 && pos.x < b.maxx + radius * 0.7 && pos.z > b.minz - radius * 0.7 && pos.z < b.maxz + radius * 0.7 && pos.y >= b.maxy - 0.1 && pos.y <= b.maxy + 0.12) return true;
  }
  return false;
}
