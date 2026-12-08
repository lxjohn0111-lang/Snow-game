// Geometry batching helper: collects primitive parts per material and merges them into few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { planksTex, shinglesTex, stoneTex, fabricTex } from './textures.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _c = new THREE.Color();

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  MATS = {
    wood: new THREE.MeshStandardMaterial({ map: planksTex(), vertexColors: true, roughness: 0.85 }),
    roof: new THREE.MeshStandardMaterial({ map: shinglesTex(), vertexColors: true, roughness: 0.9 }),
    stone: new THREE.MeshStandardMaterial({ map: stoneTex(), vertexColors: true, roughness: 0.95 }),
    flat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    fabric: new THREE.MeshStandardMaterial({ map: fabricTex(), vertexColors: true, roughness: 0.95 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.55 }),
    snow: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0xffffff }),
    glass: new THREE.MeshStandardMaterial({ color: 0x8fb4d8, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.55 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    plastic: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }),
  };
  return MATS;
}

function prepGeo(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

// scale box UVs so textures keep a consistent world size
function worldUVBox(geo, w, h, d, s, ou = 0, ov = 0) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0] * s + ou, uv.getY(i) * dims[f][1] * s + ov);
  }
}

export class MeshBuilder {
  constructor() { this.byMat = new Map(); }
  add(mat, geo, color = 0xffffff, matrix = null) {
    const g = prepGeo(geo);
    if (matrix) g.applyMatrix4(matrix);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    if (typeof color === 'function') {
      const pos = g.attributes.position, nor = g.attributes.normal;
      for (let i = 0; i < n; i++) { color(_c, pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)); col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    } else {
      _c.set(color);
      for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!this.byMat.has(mat)) this.byMat.set(mat, []);
    this.byMat.get(mat).push(g);
    return g;
  }
  static mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
    return new THREE.Matrix4().compose(_p, _q, _s);
  }
  // box positioned by its centre
  box(mat, w, h, d, x, y, z, color, o = {}) {
    let geo;
    if (o.round) geo = new RoundedBoxGeometry(w, h, d, o.seg || 2, Math.min(o.round, w / 2, h / 2, d / 2));
    else { geo = new THREE.BoxGeometry(w, h, d); worldUVBox(geo, w, h, d, o.uv ?? 0.5, o.ou ?? Math.random(), o.ov ?? 0); }
    return this.add(mat, geo, color, MeshBuilder.mat(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0));
  }
  cyl(mat, rt, rb, h, x, y, z, color, o = {}) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, o.seg || 10, 1, !!o.open);
    return this.add(mat, geo, color, MeshBuilder.mat(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0));
  }
  sphere(mat, r, x, y, z, color, o = {}) {
    const geo = new THREE.SphereGeometry(r, o.seg || 12, o.segv || 8);
    return this.add(mat, geo, color, MeshBuilder.mat(x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, o.sx || 1, o.sy || 1, o.sz || 1));
  }
  geo(mat, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    return this.add(mat, geo, color, MeshBuilder.mat(x, y, z, rx, ry, rz, sx, sy, sz));
  }
  // merge all into a group (one mesh per material)
  build(opts = {}) {
    const M = materials();
    const group = new THREE.Group();
    for (const [mat, list] of this.byMat) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      merged.computeBoundingSphere();
      const material = typeof mat === 'string' ? M[mat] : mat;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = opts.cast ?? (mat !== 'glass' && mat !== 'glow');
      mesh.receiveShadow = opts.receive ?? true;
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    this.byMat.clear();
    return group;
  }
  mergedGeometry() { // single geometry (ignores material keys) – for instancing
    const all = [];
    for (const list of this.byMat.values()) all.push(...list);
    const merged = mergeGeometries(all, false);
    this.byMat.clear();
    return merged;
  }
}

export { RoundedBoxGeometry };
