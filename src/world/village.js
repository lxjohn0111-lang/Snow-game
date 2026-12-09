// Procedural snowed-in village: lots, buildings with full interiors, loot containers, fires, landmarks, helipad.
import * as THREE from 'three';
import { MeshBuilder, materials, RoundedBoxGeometry } from './builder.js';
import { Snow, CELL } from './snow.js';
import { Colliders } from '../physics.js';
import { RNG, makeNoise2D, clamp } from '../util.js';
import { signTex, stripeTex, noteTex } from './textures.js';
import { makeTreeGeometry, makeRockGeometry, buildCampfire, buildLampPost, buildBarrel, buildCrate, buildWoodpile, buildFence, buildSnowman, buildRadioMast, buildWindsock } from './props.js';

export const WORLD = 128;
export const SNOW_H = 10;
const T = 0.24;           // wall thickness
const FLOOR = 0.15;
const WALL_H = 2.8;
const TOP = FLOOR + WALL_H;
const PITCH = 0.56;       // roof pitch radians (~32°)

const WALL_COLORS = [0x8b5a3c, 0x7a4e33, 0x9b6a45, 0x84543a, 0xa0473a, 0x4f7f86, 0xb98b3e, 0x6d5a8a, 0x5e7a4a];
const ROOF_COLORS = [0x5a4a44, 0x4a3b36, 0x7d3b2e, 0x46505c, 0x3e4a3a];

const TYPES = {
  hideout: { name: 'Hideout', w: [7, 7], d: [6, 6] },
  crew: { name: 'Cabin', w: [6.5, 7.5], d: [5.5, 6.5] },
  ranger: { name: 'Ranger Station', w: [9, 9], d: [7, 7], sign: 'RANGER STATION' },
  store: { name: 'General Store', w: [10, 10], d: [8, 8], sign: 'GENERAL STORE' },
  hardware: { name: 'Hardware', w: [9, 9], d: [7, 7], sign: 'HARDWARE' },
  diner: { name: 'Diner', w: [10, 10], d: [7, 7], sign: 'DINER' },
  post: { name: 'Post Office', w: [8, 8], d: [7, 7], sign: 'POST' },
  garage: { name: 'Garage', w: [8, 8], d: [7, 7], sign: 'GARAGE' },
  townhall: { name: 'Town Hall', w: [10, 10], d: [8.5, 8.5], sign: 'TOWN HALL' },
  house: { name: 'House', w: [7, 9], d: [6, 7] },
  cabin: { name: 'Cabin', w: [6, 7], d: [5.5, 6] },
};

export function generateVillage(seed, opts = {}) {
  const rng = new RNG(seed);
  const noise = makeNoise2D(seed * 7 + 1);
  const world = {
    seed, snow: new Snow(WORLD, SNOW_H, WORLD), colliders: new Colliders(4),
    group: new THREE.Group(), buildings: [], doors: [], containers: [], fires: [], lamps: [], landmarks: [],
    bounds: { minx: 5, minz: 5, maxx: WORLD - 5, maxz: WORLD - 5 },
    trapped: [], interactables: [], notes: [],
  };
  const M = materials();
  const outdoor = new MeshBuilder();

  // ---------- lots ----------
  const lots = [];
  for (const z of [22, 38, 90, 106]) { lots.push({ x: 51, z, face: 'E' }); lots.push({ x: 77, z, face: 'W' }); }
  for (const x of [22, 38, 90, 106]) { lots.push({ x, z: 51, face: 'S' }); lots.push({ x, z: 77, face: 'N' }); }
  lots.push({ x: 51, z: 52, face: 'E', plaza: true }, { x: 77, z: 52, face: 'W', plaza: true }, { x: 51, z: 76, face: 'E', plaza: true }, { x: 77, z: 76, face: 'W', plaza: true });
  for (const l of lots) l.x += rng.range(-1, 1), l.z += rng.range(-1, 1);

  // assign special buildings
  const taken = new Set();
  const takeLot = (filter) => {
    const cand = lots.filter((l, i) => !taken.has(i) && filter(l));
    const l = rng.pick(cand.length ? cand : lots.filter((_, i) => !taken.has(i)));
    taken.add(lots.indexOf(l)); return l;
  };
  const assignments = [];
  const hideLot = takeLot(l => l.z > 86 && !l.plaza);
  assignments.push(['hideout', hideLot]);
  assignments.push(['ranger', takeLot(l => l.z < 42 && Math.hypot(l.x - hideLot.x, l.z - hideLot.z) > 55)]);
  assignments.push(['townhall', takeLot(l => l.plaza)]);
  const crewN = opts.crewCount ?? 3;
  for (let i = 0; i < crewN; i++) assignments.push(['crew', takeLot(l => !l.plaza && Math.hypot(l.x - hideLot.x, l.z - hideLot.z) > 18 + i * 6)]);
  for (const t of ['store', 'hardware', 'diner', 'post', 'garage']) assignments.push([t, takeLot(() => true)]);
  lots.forEach((l, i) => { if (!taken.has(i)) assignments.push([rng.chance(0.55) ? 'house' : 'cabin', l]); });

  const faceRot = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };
  let bid = 0;
  for (const [type, lot] of assignments) {
    const def = TYPES[type];
    const spec = {
      id: bid++, type, name: def.name, sign: def.sign,
      x: lot.x, z: lot.z, rot: faceRot[lot.face],
      w: Math.round(rng.range(def.w[0], def.w[1]) * 2) / 2, d: Math.round(rng.range(def.d[0], def.d[1]) * 2) / 2,
      wall: type === 'hideout' ? 0x6e4a32 : rng.pick(WALL_COLORS), roof: rng.pick(ROOF_COLORS),
      porch: ['hideout', 'crew', 'cabin', 'house', 'ranger'].includes(type) && rng.chance(0.75),
    };
    world.buildings.push(spec);
  }

  // ---------- helipad (north edge) ----------
  const padX = clamp(64 + rng.range(-30, 30), 24, 104), padZ = 11.5;
  world.helipad = { x: padX, z: padZ, size: 8.5, topY: 3.0, beacons: [] };
  world.landmarks.push({ name: 'Helipad', x: padX, z: padZ, icon: 'H' });

  // ---------- snow height field ----------
  const base = opts.snowDepth ?? 3.35;
  const H = (x, z) => {
    let h = base + (noise(x * 0.035, z * 0.035, 3) - 0.5) * 1.3 + (noise(x * 0.11 + 40, z * 0.11, 2) - 0.5) * 0.35;
    for (const b of world.buildings) { // wind drift on the north side of buildings
      const dx = x - b.x, dz = z - (b.z - Math.max(b.w, b.d) / 2 - 1.5);
      const r2 = dx * dx * 0.03 + dz * dz * 0.12;
      if (r2 < 4) h += 0.75 * Math.exp(-r2);
    }
    const pd = Math.hypot(x - padX, z - padZ);
    if (pd < 9) h = h * (pd / 9) + 3.65 * (1 - pd / 9);
    return clamp(h, 2.5, 5.6);
  };
  world.snowHeightFn = H;
  world.snow.fillHeight(H);

  // ---------- buildings ----------
  for (const b of world.buildings) buildBuilding(world, b, rng, M);

  // ---------- plaza: big bonfire + flagpole + water tower ----------
  const plaza = { x: 64, z: 64 };
  buildCampfire(outdoor, plaza.x, 0, plaza.z, true);
  addFire(world, 'bonfire', plaza.x, 0, plaza.z, 1.5);
  outdoor.cyl('metal', 0.06, 0.09, 8.5, plaza.x + 3, 4.25, plaza.z + 3, 0xd0d4da, { seg: 8 });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0, 8, 4), new THREE.MeshStandardMaterial({ map: stripeTex('#2f6fb5', '#f4f4f4', 5, false), side: THREE.DoubleSide, roughness: 0.9 }));
  flag.position.set(plaza.x + 3.8, 7.9, plaza.z + 3); flag.castShadow = true;
  world.group.add(flag); world.flag = flag;
  world.landmarks.push({ name: 'Town Square', x: plaza.x, z: plaza.z, icon: 'fire' });
  // water tower
  const wtx = rng.chance(0.5) ? 112 : 16, wtz = 64 + rng.range(-20, 20);
  for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) {
    outdoor.cyl('wood', 0.16, 0.2, 9, wtx + ox, 4.5, wtz + oz, 0x6b4a32, { seg: 6 });
    world.colliders.add(wtx + ox - 0.2, 0, wtz + oz - 0.2, wtx + ox + 0.2, 9, wtz + oz + 0.2);
  }
  outdoor.cyl('wood', 2.4, 2.4, 2.8, wtx, 10.4, wtz, 0x8a5a3a, { seg: 20 });
  outdoor.cyl('roof', 0.2, 2.7, 1.4, wtx, 12.5, wtz, 0x5a4a44, { seg: 20 });
  outdoor.cyl('snow', 0.2, 2.2, 0.9, wtx, 12.75, wtz, 0xf2f6ff, { seg: 20 });
  outdoor.box('wood', 5.4, 0.15, 5.4, wtx, 8.95, wtz, 0x6b4a32);
  world.landmarks.push({ name: 'Water Tower', x: wtx, z: wtz, icon: 'tower' });

  // ---------- helipad structure ----------
  {
    const s = world.helipad.size, y = world.helipad.topY;
    for (const ox of [-1, 1]) for (const oz of [-1, 1]) for (const f of [0.45, 1]) {
      outdoor.box('wood', 0.3, y, 0.3, padX + ox * s / 2 * f, y / 2, padZ + oz * s / 2 * f, 0x5e4330);
    }
    outdoor.box('wood', s, 0.25, s, padX, y - 0.12, padZ, 0x7a6a5a);
    world.colliders.add(padX - s / 2, 0, padZ - s / 2, padX + s / 2, y, padZ + s / 2, 'pad');
    // painted H decal
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#4a4f57'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#f5d142'; g.lineWidth = 14; g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(78, 60, 28, 136); g.fillRect(150, 60, 28, 136); g.fillRect(78, 114, 100, 28);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(s - 0.4, s - 0.4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(padX, y + 0.012, padZ); pad.receiveShadow = true;
    world.group.add(pad);
    // beacons at 4 corners
    for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const bx = padX + ox * (s / 2 - 0.5), bz = padZ + oz * (s / 2 - 0.5);
      outdoor.cyl('metal', 0.22, 0.28, 0.5, bx, y + 0.25, bz, 0x3a3f47, { seg: 10 });
      outdoor.cyl('metal', 0.3, 0.22, 0.12, bx, y + 0.55, bz, 0xd8382f, { seg: 10 });
      const f = addFire(world, 'beacon', bx, y + 0.6, bz, 0.55);
      world.helipad.beacons.push(f.id);
    }
    buildWindsock(outdoor, padX + s / 2 + 1.5, padZ + 1, 7.5);
    world.colliders.add(padX + s / 2 + 1.4, 0, padZ + 0.9, padX + s / 2 + 1.6, 7.5, padZ + 1.1);
    // stairs up to the pad from the south
    for (let i = 0; i < 10; i++) {
      const sy = 0.3 * (i + 1), sz = padZ + s / 2 + 0.4 + (9 - i) * 0.45;
      outdoor.box('wood', 1.6, 0.12, 0.42, padX, sy - 0.06, sz, 0x7a5a3e);
      world.colliders.add(padX - 0.8, 0, sz - 0.21, padX + 0.8, sy, sz + 0.21);
    }
  }

  // ---------- street lamps & campfire pits & yard props ----------
  for (let z = 14; z <= 114; z += 16) for (const x of [58.5, 69.5]) {
    if (Math.abs(z - 64) < 6) continue;
    buildLampPost(outdoor, x, z); world.colliders.add(x - 0.12, 0, z - 0.12, x + 0.12, 5.6, z + 0.12);
    world.lamps.push({ x, y: 5.7, z, street: true });
  }
  for (let x = 14; x <= 114; x += 16) for (const z of [58.5, 69.5]) {
    if (Math.abs(x - 64) < 6) continue;
    buildLampPost(outdoor, x, z); world.colliders.add(x - 0.12, 0, z - 0.12, x + 0.12, 5.6, z + 0.12);
    world.lamps.push({ x, y: 5.7, z, street: true });
  }
  // yard campfires next to some buildings (like a hangout spot)
  const yardBuildings = rng.shuffle(world.buildings.filter(b => !['ranger', 'townhall'].includes(b.type))).slice(0, 6);
  for (const b of yardBuildings) {
    const [fx, fz] = toWorld(b, b.w / 2 - 1.2, b.d / 2 + 3.2);
    if (!world.snow.inBounds(fx, fz, 8)) continue;
    buildCampfire(outdoor, fx, 0, fz, false);
    addFire(world, 'pit', fx, 0, fz, 1);
    const [wx, wz] = toWorld(b, -b.w / 2 - 1.0, b.d / 2 - 1.0);
    buildWoodpile(outdoor, wx, wz, b.rot);
    world.colliders.add(wx - 0.7, 0, wz - 0.7, wx + 0.7, 1.0, wz + 0.7);
    addContainer(world, 'woodpile', wx, 0.6, wz, b.id, null, 'Woodpile');
    // barrels & crates
    const [bx, bz] = toWorld(b, b.w / 2 + 0.6, b.d / 2 - 0.6);
    buildBarrel(outdoor, bx, 0, bz, rng.pick([0x7a4b2a, 0x3f6e8c, 0x9c3b2e]));
    world.colliders.add(bx - 0.35, 0, bz - 0.35, bx + 0.35, 0.9, bz + 0.35);
  }
  // fences
  for (let i = 0; i < 10; i++) {
    const b = rng.pick(world.buildings);
    const [x0, z0] = toWorld(b, -b.w / 2 - 0.8, -b.d / 2 - 1.2), [x1, z1] = toWorld(b, b.w / 2 + 0.8, -b.d / 2 - 1.2);
    buildFence(outdoor, x0, z0, x1, z1);
  }
  // snowman on the surface near the hideout
  const hide = world.buildings.find(b => b.type === 'hideout');
  {
    const [sx, sz] = toWorld(hide, -2.5, hide.d / 2 + 5);
    const sy = H(sx, sz) - 0.25;
    buildSnowman(outdoor, sx, sy, sz);
  }

  // ---------- trees ----------
  const treeSpots = [];
  const okTree = (x, z) => {
    if (Math.abs(x - 64) < 9 || Math.abs(z - 64) < 9) return false;
    if (Math.hypot(x - padX, z - padZ) < 10) return false;
    if (Math.hypot(x - wtx, z - wtz) < 5) return false;
    for (const b of world.buildings) if (Math.abs(x - b.x) < b.w / 2 + 4 && Math.abs(z - b.z) < b.d / 2 + 5) return false;
    for (const s of treeSpots) if ((s[0] - x) ** 2 + (s[1] - z) ** 2 < 16) return false;
    return true;
  };
  for (let i = 0; i < 900 && treeSpots.length < 70; i++) {
    const x = rng.range(8, WORLD - 8), z = rng.range(8, WORLD - 8);
    if (okTree(x, z)) treeSpots.push([x, z, rng.next()]);
  }
  const outer = [];
  for (let i = 0; i < 420; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(72, 170);
    const x = 64 + Math.cos(a) * r * (Math.abs(Math.cos(a)) > 0.7 ? 1 : 1), z = 64 + Math.sin(a) * r;
    if (x > -2 && x < WORLD + 2 && z > -2 && z < WORLD + 2) continue;
    outer.push([x, z, rng.next()]);
  }
  // edge forest ring just inside bounds
  for (let x = 2; x < WORLD; x += 5) for (const z of [1.5, WORLD - 1.5]) if (rng.chance(0.8)) outer.push([x + rng.range(-1.5, 1.5), z, rng.next()]);
  for (let z = 2; z < WORLD; z += 5) for (const x of [1.5, WORLD - 1.5]) if (rng.chance(0.8)) outer.push([x, z + rng.range(-1.5, 1.5), rng.next()]);
  const treeMat = M.flat;
  // trees are instanced per 32m cell so the camera & shadow frustums can cull whole patches
  const addTrees = (list, segs, shadow, cell) => {
    for (let v = 0; v < 2; v++) {
      const all = list.filter(t => (t[2] > 0.55 ? 1 : 0) === v);
      if (!all.length) continue;
      const geo = makeTreeGeometry(v, segs);
      const cells = new Map();
      for (const t of all) { const k = Math.floor(t[0] / cell) + ',' + Math.floor(t[1] / cell); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); }
      for (const sub of cells.values()) {
      const im = new THREE.InstancedMesh(geo, treeMat, sub.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
      sub.forEach((t, i) => {
        const sc = 0.8 + (t[2] * 7.31 % 1) * 0.45;
        const inside = t[0] > 0 && t[0] < WORLD && t[1] > 0 && t[1] < WORLD;
        const baseY = inside ? 0 : outerHeight(t[0], t[1], H) - 3.2;
        p.set(t[0], baseY, t[1]); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t[2] * 40); s.set(sc, sc, sc);
        im.setMatrixAt(i, m4.compose(p, q, s));
      });
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      world.group.add(im);
      }
    }
  };
  addTrees(treeSpots, 24, true, 32);
  addTrees(outer, 10, false, 80);
  for (const t of treeSpots) world.colliders.add(t[0] - 0.4, 0, t[1] - 0.4, t[0] + 0.4, 9, t[1] + 0.4, 'tree');
  world.trees = treeSpots;

  // rocks poking out at the edges
  const rockGeo = makeRockGeometry(seed);
  const rocks = new THREE.InstancedMesh(rockGeo, M.flat, 60);
  {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < 60; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(70, 120);
      const x = 64 + Math.cos(a) * r, z = 64 + Math.sin(a) * r;
      const sc = rng.range(1.2, 3.5);
      p.set(x, outerHeight(x, z, H) - sc * 0.3, z); q.setFromEuler(new THREE.Euler(0, rng.range(0, 6), 0)); s.set(sc, sc, sc);
      rocks.setMatrixAt(i, m4.compose(p, q, s));
    }
  }
  rocks.castShadow = rocks.receiveShadow = true; world.group.add(rocks);

  // ---------- ground + outer terrain + mountains ----------
  world.group.add(makeGround(world));
  world.group.add(makeOuterTerrain(H));
  world.group.add(makeMountains(rng));

  const og = outdoor.build();
  world.group.add(og);
  world.group.add(world.snow.group);

  // ---------- clues & radio parts ----------
  placeSpecials(world, rng);
  // frequency for the radio (detective puzzle)
  world.frequency = [rng.int(1, 9), rng.int(0, 9), rng.int(0, 9), rng.int(0, 9)];

  // spawn point inside hideout
  const [sx, sz] = toWorld(hide, 0, -0.4);
  const fwd = toWorldDir(hide, 0, 1);
  world.spawn = { x: sx, y: FLOOR + 0.02, z: sz, yaw: Math.atan2(-fwd[0], -fwd[1]) };
  world.hideout = hide;
  return world;
}

// ---------------- helpers ----------------
export function toWorld(b, lx, lz) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
}
export function toWorldDir(b, lx, lz) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return [lx * c + lz * s, -lx * s + lz * c];
}
function addBoxL(world, b, x0, y0, z0, x1, y1, z1, tag) {
  const [ax, az] = toWorld(b, x0, z0), [bx, bz] = toWorld(b, x1, z1);
  return world.colliders.add(Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), tag);
}
export function shade(hex, f) {
  const r = Math.min(255, ((hex >> 16) & 255) * f) | 0, g = Math.min(255, ((hex >> 8) & 255) * f) | 0, b = Math.min(255, (hex & 255) * f) | 0;
  return (r << 16) | (g << 8) | b;
}
function addFire(world, kind, x, y, z, scale = 1, extra = {}) {
  const f = { id: world.fires.length, kind, x, y, z, scale, fuel: 0, lit: false, radius: kind === 'bonfire' ? 7 : kind === 'stove' ? 4.5 : kind === 'beacon' ? 2 : 4.5, fx: null, ...extra };
  world.fires.push(f);
  return f;
}
function addContainer(world, kind, x, y, z, building, special = null, label = null) {
  const c = { id: world.containers.length, kind, x, y, z, building, searched: false, special, label: label || CONTAINER_LABEL[kind] || 'Container', mesh: null };
  world.containers.push(c);
  return c;
}
const CONTAINER_LABEL = {
  cupboard: 'Cupboard', wardrobe: 'Wardrobe', fridge: 'Fridge', crate: 'Crate', shelf: 'Shelf', toolbox: 'Toolbox', desk: 'Desk',
  locker: 'Locker', woodpile: 'Woodpile', mailbag: 'Mail Sacks', board: 'Notice Board', register: 'Cash Register', bench: 'Workbench', woodbox: 'Wood Box',
};

function placeSpecials(world, rng) {
  const parts = ['antenna', 'battery', 'crystal'];
  const pool = rng.shuffle(world.containers.filter(c => {
    const b = world.buildings[c.building];
    return b && !['hideout'].includes(b.type) && c.kind !== 'woodpile' && c.kind !== 'woodbox';
  }));
  const usedB = new Set();
  const pick = (pref) => {
    let i = pool.findIndex(c => !c.special && !usedB.has(c.building) && pref(c));
    if (i < 0) i = pool.findIndex(c => !c.special && !usedB.has(c.building));
    if (i < 0) i = pool.findIndex(c => !c.special);
    const c = pool[i]; usedB.add(c.building); return c;
  };
  const partPref = { antenna: c => world.buildings[c.building].type === 'hardware' || c.kind === 'toolbox', battery: c => world.buildings[c.building].type === 'garage' || c.kind === 'bench', crystal: c => c.kind === 'desk' || c.kind === 'mailbag' };
  for (const p of parts) pick(partPref[p]).special = 'part:' + p;
  for (let i = 0; i < 3; i++) pick(c => c.kind === 'desk' || c.kind === 'board' || c.kind === 'mailbag' || c.kind === 'register').special = 'clue:' + i;
}

// ---------------- building construction ----------------
function buildBuilding(world, b, rng, M) {
  const { w, d } = b;
  const L = new MeshBuilder();
  const wallC = b.wall, trim = 0x3b2a1e, roofC = b.roof;
  const hw = w / 2, hd = d / 2;
  const doorX = ['store', 'diner', 'post', 'townhall', 'hardware'].includes(b.type) ? 0 : (rng.chance(0.5) ? -hw + 1.6 : hw - 1.6) * 0.6;
  const doorW = b.type === 'garage' ? 1.3 : 1.1, doorH = 2.15;
  b.doorX = doorX;
  // foundation + floor
  // (no two faces may share a plane: the foundation stops 4 cm under the floorboards, or the GPU flickers between them)
  L.box('stone', w + 0.3, 0.3, d + 0.3, 0, FLOOR - 0.04 - 0.15, 0, 0x9aa0aa);
  L.box('wood', w, 0.1, d, 0, FLOOR - 0.05, 0, b.type === 'diner' ? 0xd9d2c4 : 0xc99a6b, { uv: 0.5 });
  addBoxL(world, b, -hw, -0.6, -hd, hw, FLOOR, hd, 'floor'); // you stand on the boards (and loot lands on them)
  if (b.type === 'diner') { // checker floor
    for (let i = -hw + T + 0.5; i < hw - T; i += 1) for (let j = -hd + T + 0.5; j < hd - T; j += 1) if (((i + j) | 0) % 2 === 0)
      L.box('flat', 0.98, 0.01, 0.98, i, FLOOR + 0.008, j, 0x2e3440);
  }
  // ceiling
  L.box('wood', w - T * 2, 0.08, d - T * 2, 0, TOP - 0.04, 0, 0xb88a5c);
  // beams
  for (let x = -hw + 1.2; x < hw - 0.8; x += 1.6) L.box('wood', 0.16, 0.16, d - T * 2, x, TOP - 0.16, 0, 0x7a5236);

  // windows definition
  const wins = { front: [], back: [], left: [], right: [] };
  const span = w - 1.2;
  const nFront = b.type === 'store' || b.type === 'diner' ? 2 : 1;
  for (let i = 0; i < nFront; i++) {
    let x = nFront === 1 ? (doorX > 0 ? -hw / 2 : hw / 2) : (i === 0 ? -hw / 2 - 0.2 : hw / 2 + 0.2);
    if (Math.abs(x - doorX) < 1.4) x = doorX > 0 ? doorX - 2 : doorX + 2;
    wins.front.push({ x, w: nFront === 2 ? 1.8 : 1.1, y0: 1.0, y1: 2.15 });
  }
  wins.back.push({ x: rng.range(-span / 4, span / 4), w: 1.1, y0: 1.1, y1: 2.1 });
  wins.left.push({ x: 0, w: 1.0, y0: 1.1, y1: 2.1 });
  wins.right.push({ x: 0, w: 1.0, y0: 1.1, y1: 2.1 });

  // walls (with openings) — front wall at +z
  const wall = (len, openings, place) => {
    // returns segments in wall-local coords: x along wall, y
    const ops = openings.slice().sort((a, c) => a.x - c.x);
    let cur = -len / 2;
    const segs = [];
    for (const o of ops) {
      const a = o.x - o.w / 2, c = o.x + o.w / 2;
      if (a > cur) segs.push([cur, a, FLOOR, TOP]);
      if (o.y0 > FLOOR + 0.01) segs.push([a, c, FLOOR, o.y0]);
      segs.push([a, c, o.y1, TOP]);
      cur = c;
    }
    if (cur < len / 2) segs.push([cur, len / 2, FLOOR, TOP]);
    for (const s of segs) place(s);
  };
  const frontOps = [{ x: doorX, w: doorW, y0: FLOOR, y1: FLOOR + doorH }, ...wins.front];
  wall(w, frontOps, ([a, c, y0, y1]) => {
    L.box('wood', c - a, y1 - y0, T, (a + c) / 2, (y0 + y1) / 2, hd - T / 2, wallC);
    addBoxL(world, b, a, y0, hd - T, c, y1, hd, 'wall');
  });
  wall(w, wins.back, ([a, c, y0, y1]) => {
    L.box('wood', c - a, y1 - y0, T, -(a + c) / 2, (y0 + y1) / 2, -hd + T / 2, wallC);
    addBoxL(world, b, -c, y0, -hd, -a, y1, -hd + T, 'wall');
  });
  wall(d - T * 2, wins.left, ([a, c, y0, y1]) => {
    L.box('wood', T, y1 - y0, c - a, -hw + T / 2, (y0 + y1) / 2, (a + c) / 2, wallC);
    addBoxL(world, b, -hw, y0, a, -hw + T, y1, c, 'wall');
  });
  wall(d - T * 2, wins.right, ([a, c, y0, y1]) => {
    L.box('wood', T, y1 - y0, c - a, hw - T / 2, (y0 + y1) / 2, -(a + c) / 2, wallC);
    addBoxL(world, b, hw - T, y0, -c, hw, y1, -a, 'wall');
  });
  // window panes & frames (colliders block windows)
  const windowAt = (cx, cz, along, ww, y0, y1, inward) => {
    // along: 'x' or 'z' ; inward: unit vector pointing into the room (local)
    const h = y1 - y0, ym = (y0 + y1) / 2;
    const gx = cx + inward[0] * (T / 2 - 0.05), gz = cz + inward[1] * (T / 2 - 0.05);
    if (along === 'x') {
      L.box('glass', ww, h, 0.03, gx, ym, gz, 0xffffff);
      L.box('wood', ww + 0.16, 0.1, T + 0.08, cx, y0 - 0.02, cz, trim); L.box('wood', ww + 0.16, 0.1, T + 0.04, cx, y1 + 0.02, cz, trim);
      L.box('wood', 0.08, h, T + 0.04, cx - ww / 2 - 0.02, ym, cz, trim); L.box('wood', 0.08, h, T + 0.04, cx + ww / 2 + 0.02, ym, cz, trim);
      L.box('wood', 0.05, h, 0.05, gx, ym, gz, trim); L.box('wood', ww, 0.05, 0.05, gx, ym, gz, trim);
      // shutters outside
      const out = [-inward[0], -inward[1]];
      if (rng.chance(0.6)) for (const s of [-1, 1]) L.box('wood', ww * 0.45, h + 0.05, 0.05, cx + s * (ww * 0.72 + 0.05), ym, cz + out[1] * (T / 2 + 0.04), rng.pick([0x2f5d62, 0x8c2f2f, 0x35503a, 0x5b4636]));
    } else {
      L.box('glass', 0.03, h, ww, gx, ym, gz, 0xffffff);
      L.box('wood', T + 0.08, 0.1, ww + 0.16, cx, y0 - 0.02, cz, trim); L.box('wood', T + 0.04, 0.1, ww + 0.16, cx, y1 + 0.02, cz, trim);
      L.box('wood', T + 0.04, h, 0.08, cx, ym, cz - ww / 2 - 0.02, trim); L.box('wood', T + 0.04, h, 0.08, cx, ym, cz + ww / 2 + 0.02, trim);
      L.box('wood', 0.05, h, 0.05, gx, ym, gz, trim); L.box('wood', 0.05, 0.05, ww, gx, ym, gz, trim);
    }
  };
  for (const o of wins.front) { windowAt(o.x, hd - T / 2, 'x', o.w, o.y0, o.y1, [0, -1]); addBoxL(world, b, o.x - o.w / 2, o.y0, hd - T, o.x + o.w / 2, o.y1, hd); }
  for (const o of wins.back) { windowAt(-o.x, -hd + T / 2, 'x', o.w, o.y0, o.y1, [0, 1]); addBoxL(world, b, -o.x - o.w / 2, o.y0, -hd, -o.x + o.w / 2, o.y1, -hd + T); }
  for (const o of wins.left) { windowAt(-hw + T / 2, o.x, 'z', o.w, o.y0, o.y1, [1, 0]); addBoxL(world, b, -hw, o.y0, o.x - o.w / 2, -hw + T, o.y1, o.x + o.w / 2); }
  for (const o of wins.right) { windowAt(hw - T / 2, -o.x, 'z', o.w, o.y0, o.y1, [-1, 0]); addBoxL(world, b, hw - T, o.y0, -o.x - o.w / 2, hw, o.y1, -o.x + o.w / 2); }

  // door frame
  L.box('wood', doorW + 0.2, 0.14, T + 0.1, doorX, FLOOR + doorH + 0.07, hd - T / 2, trim);
  L.box('wood', 0.1, doorH, T + 0.1, doorX - doorW / 2 - 0.05, FLOOR + doorH / 2, hd - T / 2, trim);
  L.box('wood', 0.1, doorH, T + 0.1, doorX + doorW / 2 + 0.05, FLOOR + doorH / 2, hd - T / 2, trim);
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) L.box('wood', 0.32, WALL_H + 0.3, 0.32, sx * (hw - 0.1), FLOOR + WALL_H / 2, sz * (hd - 0.1), 0x5c3d26);
  // top + bottom trim beams
  L.box('wood', w + 0.1, 0.2, 0.3, 0, TOP - 0.05, hd - 0.1, 0x5c3d26); L.box('wood', w + 0.1, 0.2, 0.3, 0, TOP - 0.05, -hd + 0.1, 0x5c3d26);
  // boarded-up planks on some walls (the abandoned look)
  if (rng.chance(0.6)) {
    const o = wins.left[0];
    L.box('wood', 0.07, 0.2, o.w + 0.5, -hw - 0.02, 1.6, o.x, 0x9a7048, { rx: 0.5 });
    L.box('wood', 0.07, 0.2, o.w + 0.5, -hw - 0.02, 1.7, o.x, 0x8a6040, { rx: -0.4 });
  }

  // gable roof (ridge along local x)
  const o = 0.55, ridgeH = hd * Math.tan(PITCH);
  const slopeLen = (hd + o) / Math.cos(PITCH);
  const rt = 0.18;
  for (const s of [-1, 1]) {
    const cz = s * (hd + o) / 2, cy = TOP + ridgeH - (hd + o) / 2 * Math.tan(PITCH) + rt / 2;
    L.box('roof', w + o * 2, rt, slopeLen, 0, cy, cz, roofC, { rx: s * PITCH, uv: 0.6 });
    // thick snow cap
    const capT = 0.42;
    L.add('snow', new RoundedBoxGeometry(w + o * 2 + 0.1, capT, slopeLen + 0.05, 2, 0.18), 0xf4f7ff,
      MeshBuilder.mat(0, cy + Math.cos(PITCH) * (rt / 2 + capT / 2 - 0.05), cz + s * Math.sin(PITCH) * (rt / 2 + capT / 2 - 0.05), s * PITCH, 0, 0));
    // eave icicles
    for (let x = -hw - o + 0.3; x < hw + o - 0.2; x += 0.35 + Math.random() * 0.3) {
      const len = 0.15 + Math.random() * 0.4;
      L.add('glass', new THREE.ConeGeometry(0.04, len, 5), 0xffffff, MeshBuilder.mat(x, TOP - o * Math.tan(PITCH) - len / 2 + 0.02, s * (hd + o - 0.05), Math.PI, 0, 0));
    }
  }
  L.add('snow', new RoundedBoxGeometry(w + o * 2 + 0.1, 0.3, 0.6, 2, 0.14), 0xf4f7ff, MeshBuilder.mat(0, TOP + ridgeH + 0.28, 0));
  // gable triangles
  const tri = new THREE.Shape();
  tri.moveTo(-hd, 0); tri.lineTo(hd, 0); tri.lineTo(0, ridgeH); tri.closePath();
  for (const s of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(tri, { depth: T, bevelEnabled: false });
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
    L.add('wood', g, wallC, MeshBuilder.mat(s * hw - (s > 0 ? T : 0), TOP, 0, 0, Math.PI / 2, 0));
  }
  // roof collision (stepped approximation) so you can stand on the roof
  for (let i = 0; i < 4; i++) {
    const zz = (hd + o) * (1 - i / 4);
    addBoxL(world, b, -hw - o, TOP, -zz, hw + o, TOP + ridgeH * (i + 1) / 4, zz, 'roof');
  }
  // chimney
  const chX = hw - 1.3;
  L.box('stone', 0.75, ridgeH + 1.6, 0.75, chX, TOP + ridgeH / 2 + 0.5, -hd / 2, 0x8d8f99);
  L.box('stone', 0.9, 0.15, 0.9, chX, TOP + ridgeH + 1.35, -hd / 2, 0x6d6f79);
  L.add('snow', new RoundedBoxGeometry(0.85, 0.2, 0.85, 2, 0.09), 0xf4f7ff, MeshBuilder.mat(chX, TOP + ridgeH + 1.5, -hd / 2));
  b.chimney = toWorld(b, chX, -hd / 2).concat([TOP + ridgeH + 1.5]);

  // porch
  if (b.porch) {
    const pd = 1.6;
    L.box('wood', w * 0.7, 0.12, pd, doorX * 0.5, FLOOR, hd + pd / 2, 0x8a6240);
    for (const sx of [-1, 1]) L.box('wood', 0.16, 2.6, 0.16, doorX * 0.5 + sx * w * 0.33, 1.4, hd + pd - 0.1, 0x6e4a2b);
    L.box('roof', w * 0.75, 0.1, pd + 0.4, doorX * 0.5, 2.85, hd + pd / 2 + 0.1, roofC, { rx: 0.25 });
    L.box('wood', 0.8, 0.1, 0.35, doorX, 0.06, hd + pd + 0.2, 0x7a5236);
  }
  // shop sign standing above the roofline (visible above snow) + awnings
  if (b.sign) {
    const tex = signTex(b.sign, { bg: b.type === 'ranger' ? '#2f4a32' : '#5b3a24', fg: b.type === 'diner' ? '#ffd2d2' : '#ffe9b8', size: b.sign.length > 11 ? 100 : 130 });
    const sw = Math.min(w * 0.85, 6.5), sh = sw / 4;
    const sm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    const sg = new THREE.BoxGeometry(sw, sh, 0.12);
    const mesh = new THREE.Mesh(sg, [M.flat, M.flat, M.flat, M.flat, sm, M.flat]);
    // fix vertex colours for flat mats
    const cols = new Float32Array(sg.attributes.position.count * 3).fill(0.25);
    sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const [sx, sz] = toWorld(b, 0, hd + 0.25);
    mesh.position.set(sx, TOP + 1.35 + sh / 2, sz); mesh.rotation.y = b.rot; mesh.castShadow = true;
    world.group.add(mesh);
    for (const s of [-1, 1]) L.box('wood', 0.12, 1.5, 0.12, s * (sw / 2 - 0.4), TOP + 0.75, hd + 0.2, 0x4a3020);
    L.add('snow', new RoundedBoxGeometry(sw + 0.1, 0.16, 0.3, 2, 0.07), 0xf4f7ff, MeshBuilder.mat(0, TOP + 1.35 + sh + 0.06, hd + 0.25));
    if (['store', 'diner', 'hardware', 'post'].includes(b.type)) {
      const am = new THREE.MeshStandardMaterial({ map: stripeTex(b.type === 'diner' ? '#c0392b' : '#2e86c1', b.type === 'store' ? '#27ae60' : '#f4f4f4', 8, true), roughness: 0.9, side: THREE.DoubleSide, vertexColors: true });
      for (const wo of wins.front) L.box(am, wo.w + 0.5, 0.06, 0.9, wo.x, wo.y1 + 0.35, hd + 0.42, 0xffffff, { rx: -0.45, uv: 0.5 });
    }
  }
  if (b.type === 'ranger') {
    const [mx, mz] = toWorld(b, -hw + 1.2, -hd - 1.2);
    buildRadioMast(L, -hw + 1.2, -hd - 1.2, 13);
    world.colliders.add(mx - 0.45, 0, mz - 0.45, mx + 0.45, 13, mz + 0.45);
    b.mastTop = [mx, 15.3, mz];
    world.landmarks.push({ name: 'Ranger Station', x: b.x, z: b.z, icon: 'radio' });
  }
  if (b.type === 'townhall') { // bell tower
    const tx = 0, tz = hd - 1.6;
    L.box('wood', 2.2, 4.5, 2.2, tx, TOP + 2.2, tz, wallC);
    L.box('wood', 2.4, 0.2, 2.4, tx, TOP + 4.5, tz, trim);
    for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) L.box('wood', 0.22, 1.6, 0.22, tx + ox * 1.0, TOP + 5.4, tz + oz * 1.0, trim);
    L.sphere('metal', 0.45, tx, TOP + 5.3, tz, 0xd4a537, { sy: 1.2 });
    L.add('roof', new THREE.ConeGeometry(1.9, 2.4, 4), roofC, MeshBuilder.mat(tx, TOP + 7.4, tz, 0, Math.PI / 4, 0));
    L.add('snow', new THREE.ConeGeometry(1.5, 1.2, 4), 0xf4f7ff, MeshBuilder.mat(tx, TOP + 8.0, tz, 0, Math.PI / 4, 0));
    // clock face
    const cc = document.createElement('canvas'); cc.width = cc.height = 128; const g = cc.getContext('2d');
    g.fillStyle = '#f4ecd2'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.strokeStyle = '#3b2a1e'; g.lineWidth = 6; g.stroke();
    g.lineWidth = 7; g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 24); g.moveTo(64, 64); g.lineTo(92, 72); g.stroke();
    const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace;
    const clock = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshStandardMaterial({ map: ct }));
    const [cx, cz] = toWorld(b, tx, tz + 1.12);
    clock.position.set(cx, TOP + 3.2, cz); clock.rotation.y = b.rot; world.group.add(clock);
    world.landmarks.push({ name: 'Town Hall', x: b.x, z: b.z, icon: 'bell' });
  }

  // interior furniture
  furnish(world, b, L, rng, { hw, hd, doorX });

  const grp = L.build();
  grp.position.set(b.x, 0, b.z); grp.rotation.y = b.rot;
  grp.updateMatrixWorld(true);
  world.group.add(grp);
  b.group = grp;

  // door (animated)
  const dg = new MeshBuilder();
  const dcol = rng.pick([0x2f5d62, 0x8c2f2f, 0x35503a, 0x6b4a32, 0x3f4a6b]);
  dg.box('wood', doorW, doorH, 0.07, doorW / 2, doorH / 2, 0, dcol);
  dg.box('wood', doorW * 0.75, doorH * 0.35, 0.09, doorW / 2, doorH * 0.72, 0, shade(dcol, 0.82));
  dg.box('wood', doorW * 0.75, doorH * 0.35, 0.09, doorW / 2, doorH * 0.3, 0, shade(dcol, 0.82));
  dg.sphere('metal', 0.05, doorW - 0.15, doorH * 0.5, 0.07, 0xd4a537);
  dg.sphere('metal', 0.05, doorW - 0.15, doorH * 0.5, -0.07, 0xd4a537);
  const door = dg.build();
  const [hx, hz] = toWorld(b, doorX - doorW / 2, hd - T + 0.06);
  const pivot = new THREE.Group(); pivot.position.set(hx, FLOOR, hz); pivot.rotation.y = b.rot; pivot.add(door);
  world.group.add(pivot);
  const dcoll = addBoxL(world, b, doorX - doorW / 2, FLOOR, hd - T, doorX + doorW / 2, FLOOR + doorH, hd - T + 0.12, 'door');
  const [dx, dz] = toWorld(b, doorX, hd - T / 2);
  const dr = { id: world.doors.length, building: b.id, x: dx, y: 1.1, z: dz, pivot, baseRot: b.rot, open: false, angle: 0, collider: dcoll };
  world.doors.push(dr);
  b.door = dr.id;

  // carve the snow out of the interior and the roof prism
  const snow = world.snow;
  // carve out to the outer face of the walls (and below the floor) so the voxel surface never bleeds into rooms
  const inner = { x0: -hw - 0.04, x1: hw + 0.04, z0: -hd - 0.04, z1: hd + 0.04 };
  const [ax, az] = toWorld(b, inner.x0, inner.z0), [cx2, cz2] = toWorld(b, inner.x1, inner.z1);
  snow.carveBox(Math.min(ax, cx2), -1, Math.min(az, cz2), Math.max(ax, cx2), TOP + 0.05, Math.max(az, cz2));
  carveRoof(snow, b, hw + o + 0.05, hd + o + 0.05, ridgeH, rt + 0.36);
  // interior bounds (for "inside building" checks)
  const [ix0, iz0] = toWorld(b, -hw + T, -hd + T), [ix1, iz1] = toWorld(b, hw - T, hd - T);
  b.inner = { minx: Math.min(ix0, ix1), maxx: Math.max(ix0, ix1), minz: Math.min(iz0, iz1), maxz: Math.max(iz0, iz1), maxy: TOP };
  const [ox0, oz0] = toWorld(b, -hw, -hd), [ox1, oz1] = toWorld(b, hw, hd);
  b.outer = { minx: Math.min(ox0, ox1), maxx: Math.max(ox0, ox1), minz: Math.min(oz0, oz1), maxz: Math.max(oz0, oz1) };
}

function carveRoof(snow, b, ex, ez, ridgeH, extra) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  const R = Math.hypot(ex, ez) + 1;
  const i0 = Math.max(0, Math.floor((b.x - R) / CELL)), i1 = Math.min(snow.NX, Math.ceil((b.x + R) / CELL));
  const k0 = Math.max(0, Math.floor((b.z - R) / CELL)), k1 = Math.min(snow.NZ, Math.ceil((b.z + R) / CELL));
  const j0 = Math.floor((TOP - 0.6) / CELL), j1 = Math.min(snow.NY, Math.ceil((TOP + ridgeH + extra + 1) / CELL));
  const cp = Math.cos(PITCH);
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
    const wx = i * CELL - b.x, wz = k * CELL - b.z;
    const lx = wx * c - wz * s, lz = wx * s + wz * c; // inverse rotation
    const bx = Math.abs(lx) - ex, bz = Math.abs(lz) - ez;
    if (bx > 1 || bz > 1) continue;
    for (let j = j0; j <= j1; j++) {
      const y = j * CELL;
      const roofY = TOP + (ez - 0.6 - Math.abs(lz)) * Math.tan(PITCH) + extra;
      const sd = Math.max(bx, bz, (y - roofY) * cp, (TOP - 0.6) - y);
      const n = snow.idx(i, j, k);
      let v = 128 + sd * 256;
      if (v < snow.d[n]) snow.d[n] = v < 0 ? 0 : v;
    }
  }
  snow.markDirty(i0, i1, k0, k1);
}

// ---------------- furniture ----------------
function furnish(world, b, L, rng, { hw, hd, doorX }) {
  const ix0 = -hw + T, ix1 = hw - T, iz0 = -hd + T, iz1 = hd - T;
  const col = (x0, z0, x1, z1, y1 = 1.0) => addBoxL(world, b, Math.min(x0, x1), FLOOR, Math.min(z0, z1), Math.max(x0, x1), FLOOR + y1, Math.max(z0, z1), 'furn');
  const cont = (kind, lx, lz, special = null, label = null, ly = 0.9) => {
    const [x, z] = toWorld(b, lx, lz);
    return addContainer(world, kind, x, FLOOR + ly, z, b.id, special, label);
  };
  const wood = 0x8a5a3a, dark = 0x5a3a26;
  // --- reusable furniture ---
  const bed = (x, z, ry = 0, blanket = rng.pick([0xc0392b, 0x2e86c1, 0x27ae60, 0x8e44ad, 0xd68910])) => {
    const W = 1.1, D = 2.0;
    const rot = (lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
    L.box('wood', W, 0.35, D, x, FLOOR + 0.2, z, wood, { ry });
    L.box('fabric', W - 0.1, 0.2, D - 0.1, x, FLOOR + 0.45, z, 0xf2efe6, { ry, round: 0.08 });
    const [bx, bz] = rot(0, 0.25); L.box('fabric', W, 0.16, D * 0.7, bx, FLOOR + 0.55, bz, blanket, { ry, round: 0.07 });
    const [px, pz] = rot(0, -D / 2 + 0.3); L.box('fabric', W * 0.7, 0.14, 0.35, px, FLOOR + 0.62, pz, 0xffffff, { ry, round: 0.07 });
    const [hx, hz] = rot(0, -D / 2 - 0.03); L.box('wood', W + 0.1, 1.0, 0.1, hx, FLOOR + 0.5, hz, dark, { ry });
    const ext = Math.abs(Math.sin(ry)) > 0.5 ? [D / 2, W / 2] : [W / 2, D / 2];
    col(x - ext[0], z - ext[1], x + ext[0], z + ext[1], 0.62);
  };
  const table = (x, z, round = false) => {
    if (round) L.cyl('wood', 0.6, 0.6, 0.06, x, FLOOR + 0.75, z, wood, { seg: 18 }); else L.box('wood', 1.3, 0.07, 0.85, x, FLOOR + 0.75, z, wood);
    L.cyl('wood', 0.06, 0.08, 0.72, x, FLOOR + 0.37, z, dark);
    L.box('wood', 0.5, 0.05, 0.5, x, FLOOR + 0.03, z, dark);
    // tabletop clutter
    L.cyl('plastic', 0.05, 0.04, 0.1, x + 0.2, FLOOR + 0.83, z + 0.1, 0xf4f4f4, { seg: 10 });
    L.cyl('plastic', 0.12, 0.1, 0.03, x - 0.25, FLOOR + 0.8, z - 0.1, 0xf4f4f4, { seg: 14 });
    col(x - 0.65, z - 0.45, x + 0.65, z + 0.45, 0.8);
  };
  const chair = (x, z, ry) => {
    L.box('wood', 0.45, 0.06, 0.45, x, FLOOR + 0.45, z, wood, { ry });
    for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = ox * 0.18, lz = oz * 0.18;
      L.box('wood', 0.05, 0.45, 0.05, x + lx * Math.cos(ry) + lz * Math.sin(ry), FLOOR + 0.22, z - lx * Math.sin(ry) + lz * Math.cos(ry), dark, { ry });
    }
    const bx = x - 0.2 * Math.sin(ry), bz = z - 0.2 * Math.cos(ry);
    L.box('wood', 0.45, 0.5, 0.05, bx, FLOOR + 0.72, bz, wood, { ry });
  };
  const cupboard = (x, z, ry, kind = 'cupboard', color = wood, w = 1.2, h = 1.9, special = null) => {
    const dx = Math.sin(ry), dz = Math.cos(ry); // facing direction
    L.box('wood', w, h, 0.55, x, FLOOR + h / 2, z, color, { ry });
    L.box('wood', w / 2 - 0.06, h - 0.2, 0.04, x + (-w / 4) * Math.cos(ry) + dx * 0.28, FLOOR + h / 2, z - (-w / 4) * Math.sin(ry) + dz * 0.28, shade(color, 0.88), { ry });
    L.box('wood', w / 2 - 0.06, h - 0.2, 0.04, x + (w / 4) * Math.cos(ry) + dx * 0.28, FLOOR + h / 2, z - (w / 4) * Math.sin(ry) + dz * 0.28, shade(color, 0.88), { ry });
    L.sphere('metal', 0.035, x + 0.07 * Math.cos(ry) + dx * 0.31, FLOOR + h / 2, z - 0.07 * Math.sin(ry) + dz * 0.31, 0xd4a537);
    L.sphere('metal', 0.035, x - 0.07 * Math.cos(ry) + dx * 0.31, FLOOR + h / 2, z + 0.07 * Math.sin(ry) + dz * 0.31, 0xd4a537);
    const ext = Math.abs(Math.sin(ry)) > 0.5 ? [0.3, w / 2] : [w / 2, 0.3];
    col(x - ext[0], z - ext[1], x + ext[0], z + ext[1], h);
    return cont(kind, x + dx * 0.55, z + dz * 0.55, special, null, Math.min(1.1, h * 0.55));
  };
  const fridge = (x, z, ry) => {
    const dx = Math.sin(ry), dz = Math.cos(ry);
    L.box('plastic', 0.8, 1.8, 0.7, x, FLOOR + 0.9, z, 0xeef1f4, { ry, round: 0.08 });
    L.box('plastic', 0.04, 0.5, 0.04, x + 0.28 * Math.cos(ry) + dx * 0.37, FLOOR + 1.2, z - 0.28 * Math.sin(ry) + dz * 0.37, 0x9aa3ad, { ry });
    L.box('flat', 0.78, 0.02, 0.02, x + dx * 0.36, FLOOR + 1.25, z + dz * 0.36, 0xb6bec8, { ry });
    col(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 1.8);
    return cont('fridge', x + dx * 0.6, z + dz * 0.6);
  };
  const crate = (x, z, s = 0.75, kind = 'crate') => {
    buildCrate(L, x, FLOOR, z, s, rng.range(-0.3, 0.3));
    col(x - s / 2, z - s / 2, x + s / 2, z + s / 2, s);
    return cont(kind, x, z, null, null, s * 0.6);
  };
  const stove = (x, z, ry) => {
    L.box('metal', 0.8, 0.75, 0.6, x, FLOOR + 0.42, z, 0x2a2b30, { ry, round: 0.05 });
    L.box('metal', 0.9, 0.06, 0.7, x, FLOOR + 0.82, z, 0x3a3b40, { ry });
    for (const ox of [-0.3, 0.3]) for (const oz of [-0.22, 0.22]) L.box('metal', 0.06, 0.1, 0.06, x + ox, FLOOR + 0.03, z + oz, 0x2a2b30);
    L.cyl('metal', 0.08, 0.08, TOP - FLOOR - 0.85, x - 0.15 * Math.sin(ry), FLOOR + 0.85 + (TOP - FLOOR - 0.85) / 2, z - 0.15 * Math.cos(ry), 0x2a2b30, { seg: 10 });
    const dx = Math.sin(ry), dz = Math.cos(ry);
    L.box('glow', 0.4, 0.06, 0.02, x + dx * 0.31, FLOOR + 0.35, z + dz * 0.31, 0x5a2a10, { ry });
    col(x - 0.45, z - 0.45, x + 0.45, z + 0.45, 0.85);
    const [wx, wz] = toWorld(b, x + dx * 0.4, z + dz * 0.4);
    const f = addFire(world, 'stove', wx, FLOOR + 0.25, wz, 0.45, { building: b.id });
    // wood box next to stove
    const bx2 = x + 0.8 * Math.cos(ry), bz2 = z - 0.8 * Math.sin(ry);
    L.box('wood', 0.6, 0.4, 0.45, bx2, FLOOR + 0.2, bz2, dark, { ry });
    for (let i = 0; i < 3; i++) L.cyl('flat', 0.07, 0.07, 0.55, bx2 - 0.15 + i * 0.15, FLOOR + 0.42, bz2, 0x8a5a34, { rz: Math.PI / 2, ry: ry + Math.PI / 2, seg: 7 });
    col(bx2 - 0.3, bz2 - 0.3, bx2 + 0.3, bz2 + 0.3, 0.45);
    cont('woodbox', bx2 + dx * 0.4, bz2 + dz * 0.4, null, 'Wood Box', 0.4);
    return f;
  };
  const rug = (x, z, w, d, c) => L.box('fabric', w, 0.02, d, x, FLOOR + 0.013, z, c, { round: 0.01 });
  const shelfUnit = (x, z, ry, len = 2.2, kind = 'shelf') => {
    const dx = Math.sin(ry), dz = Math.cos(ry);
    L.box('wood', len, 1.9, 0.08, x - dx * 0.25, FLOOR + 0.95, z - dz * 0.25, dark, { ry });
    for (let s = 0; s < 4; s++) {
      const y = FLOOR + 0.2 + s * 0.52;
      L.box('wood', len, 0.05, 0.5, x, y, z, wood, { ry });
      // merchandise
      for (let i = 0; i < len / 0.22 - 1; i++) {
        if (rng.chance(0.25)) continue;
        const lx = -len / 2 + 0.18 + i * 0.22;
        const px = x + lx * Math.cos(ry), pz = z - lx * Math.sin(ry);
        const c = rng.pick([0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0xe67e22, 0x9b59b6, 0xecf0f1]);
        if (rng.chance(0.5)) L.cyl('plastic', 0.07, 0.07, 0.17, px, y + 0.11, pz, c, { seg: 8 });
        else L.box('plastic', 0.16, 0.26, 0.1, px, y + 0.155, pz, c, { ry });
      }
    }
    for (const e of [-1, 1]) L.box('wood', 0.06, 1.9, 0.5, x + e * len / 2 * Math.cos(ry), FLOOR + 0.95, z - e * len / 2 * Math.sin(ry), dark, { ry });
    const ext = Math.abs(Math.sin(ry)) > 0.5 ? [0.3, len / 2] : [len / 2, 0.3];
    col(x - ext[0], z - ext[1], x + ext[0], z + ext[1], 1.9);
    return cont(kind, x + dx * 0.55, z + dz * 0.55, null, null, 1.0);
  };
  const counter = (x, z, len, ry = 0, color = wood) => {
    L.box('wood', len, 1.0, 0.6, x, FLOOR + 0.5, z, color, { ry });
    L.box('wood', len + 0.1, 0.06, 0.7, x, FLOOR + 1.02, z, 0xd9b27c, { ry });
    const ext = Math.abs(Math.sin(ry)) > 0.5 ? [0.3, len / 2] : [len / 2, 0.3];
    col(x - ext[0], z - ext[1], x + ext[0], z + ext[1], 1.05);
  };
  const lamp = (x, z, h = 0.4) => {
    L.cyl('flat', 0.02, 0.02, h, x, TOP - h / 2 - 0.05, z, 0x222222, { seg: 4 });
    L.cyl('metal', 0.08, 0.28, 0.22, x, TOP - h - 0.12, z, 0x2f5d62, { seg: 14, open: true });
    L.sphere('glow', 0.08, x, TOP - h - 0.2, z, 0xffd58a);
    const [wx, wz] = toWorld(b, x, z);
    world.lamps.push({ x: wx, y: TOP - h - 0.35, z: wz, building: b.id });
  };
  const frame = (x, z, ry, w = 0.6, h = 0.45) => {
    L.box('wood', w + 0.08, h + 0.08, 0.04, x, 1.7, z, 0x4a3020, { ry });
    L.box('flat', w, h, 0.05, x, 1.7, z, rng.pick([0x6fa8dc, 0x93c47d, 0xe6b8af, 0xffe599, 0xb4a7d6]), { ry });
  };
  const ix = (f) => ix0 + (ix1 - ix0) * f, iz = (f) => iz0 + (iz1 - iz0) * f;
  // keep the door area clear: door at (doorX, iz1)
  const t = b.type;
  lamp(0, 0);
  if (t === 'hideout' || t === 'crew' || t === 'cabin') {
    bed(ix0 + 0.65, iz0 + 1.1, 0);
    b.stove = stove(ix1 - 0.6, iz0 + 0.5, 0).id;
    table(0.2, 0.1); chair(0.2, -0.6, 0); chair(0.2, 0.8, Math.PI);
    rug(0.2, 0.1, 2.4, 1.8, rng.pick([0x9c3b2e, 0x3b5e8c, 0x6b7c3b]));
    cupboard(ix0 + 0.35, iz1 - 1.1, Math.PI / 2, 'cupboard', wood, 1.1, 1.7);
    if (t !== 'hideout') crate(ix1 - 0.55, iz1 - 0.6, 0.7);
    else crate(ix1 - 0.55, iz1 - 0.6, 0.7, 'starter');
    frame(ix(0.5), iz0 + 0.01, 0);
    if (t === 'hideout') { // the crew's hideout: chalkboard plan + lit stove
      const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d');
      g.fillStyle = '#2d3b34'; g.fillRect(0, 0, 512, 320); g.strokeStyle = '#8a5a34'; g.lineWidth = 18; g.strokeRect(0, 0, 512, 320);
      g.fillStyle = '#f4f4f4'; g.font = '40px "Lilita One", sans-serif'; g.fillText('THE PLAN:', 30, 60);
      g.font = '30px "Lilita One", sans-serif';
      ['1. dig out', '2. find the crew', '3. fix radio + call for help', '4. get to the helipad!', '(no more snow vacations)'].forEach((l, i) => g.fillText(l, 36, 108 + i * 42));
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.9 }));
      const [px, pz] = toWorld(b, ix1 - 0.02, 0.2); m.position.set(px, 1.65, pz); m.rotation.y = b.rot - Math.PI / 2; world.group.add(m);
    }
    if (t === 'crew') world.trapped.push({ building: b.id, pos: toWorld(b, 0.2, -1.0) });
  } else if (t === 'house') {
    bed(ix0 + 0.65, iz0 + 1.1, 0);
    b.stove = stove(ix1 - 0.6, iz0 + 0.5, 0).id;
    fridge(ix1 - 0.5, iz1 - 1.6, -Math.PI / 2);
    table(0, 0.2, true); chair(-0.7, 0.2, Math.PI / 2); chair(0.7, 0.2, -Math.PI / 2);
    cupboard(ix0 + 0.35, iz1 - 1.4, Math.PI / 2, 'wardrobe', 0x6e4a32, 1.2, 2.0);
    shelfUnit(ix(0.45), iz0 + 0.35, 0, 1.4, 'cupboard');
    rug(0, 0.2, 2.6, 2.0, rng.pick([0x9c3b2e, 0x3b5e8c, 0x6b7c3b, 0x7d5a8c]));
    frame(ix0 + 0.01, 0, Math.PI / 2);
  } else if (t === 'store') {
    shelfUnit(ix(0.28), iz(0.3), 0, 2.4); shelfUnit(ix(0.72), iz(0.3), 0, 2.4);
    shelfUnit(ix0 + 0.35, iz(0.62), Math.PI / 2, 2.0);
    fridge(ix1 - 0.5, iz(0.45), -Math.PI / 2); fridge(ix1 - 0.5, iz(0.45) + 0.85, -Math.PI / 2);
    counter(ix(0.7), iz1 - 1.5, 2.0);
    L.box('metal', 0.4, 0.3, 0.35, ix(0.7) + 0.5, FLOOR + 1.2, iz1 - 1.5, 0x5a6470);
    cont('register', ix(0.7) + 0.5, iz1 - 1.0, null, 'Cash Register', 1.0);
    crate(ix0 + 0.5, iz0 + 0.5); crate(ix0 + 1.3, iz0 + 0.45, 0.6);
    b.stove = stove(ix(0.5), iz0 + 0.45, 0).id;
  } else if (t === 'diner') {
    counter(ix(0.35), iz(0.4), 3.2, 0, 0xc0392b);
    for (let i = 0; i < 4; i++) { const x = ix(0.35) - 1.2 + i * 0.8; L.cyl('metal', 0.2, 0.2, 0.08, x, FLOOR + 0.72, iz(0.4) + 0.65, 0xc0392b, { seg: 12 }); L.cyl('metal', 0.04, 0.04, 0.7, x, FLOOR + 0.35, iz(0.4) + 0.65, 0xbbbbbb, { seg: 6 }); }
    fridge(ix0 + 0.5, iz0 + 0.5, 0); b.stove = stove(ix(0.35), iz0 + 0.45, 0).id;
    cupboard(ix(0.6), iz0 + 0.33, 0, 'cupboard', 0xeeeeee, 1.0, 1.0);
    for (const fz of [iz(0.25), iz(0.62)]) { table(ix1 - 1.0, fz); L.box('fabric', 1.3, 0.5, 0.5, ix1 - 1.0, FLOOR + 0.25, fz - 0.7, 0xc0392b, { round: 0.08 }); L.box('fabric', 1.3, 0.5, 0.5, ix1 - 1.0, FLOOR + 0.25, fz + 0.7, 0xc0392b, { round: 0.08 }); }
    cont('register', ix(0.35) + 1.2, iz(0.4) + 0.5, null, 'Cash Register', 1.0);
  } else if (t === 'hardware') {
    shelfUnit(ix(0.3), iz(0.35), 0, 2.2, 'toolbox'); shelfUnit(ix(0.75), iz(0.35), 0, 2.0, 'shelf');
    counter(ix(0.3), iz1 - 1.4, 1.8, 0, 0x6e4a32);
    L.box('wood', 1.8, 0.08, 0.7, ix1 - 0.5, FLOOR + 0.9, 0, 0x9a7048, { ry: Math.PI / 2 }); col(ix1 - 0.85, -0.9, ix1 - 0.15, 0.9, 0.95);
    cont('bench', ix1 - 1.0, 0, null, 'Workbench', 0.9);
    buildBarrel(L, ix0 + 0.5, FLOOR, iz0 + 0.5, 0x3f6e8c); col(ix0 + 0.15, iz0 + 0.15, ix0 + 0.85, iz0 + 0.85, 0.9);
    crate(ix0 + 0.5, iz1 - 0.8, 0.7, 'toolbox');
    b.stove = stove(ix(0.55), iz0 + 0.45, 0).id;
  } else if (t === 'post') {
    counter(0, iz(0.55), 3.0, 0, 0x6e4a32);
    shelfUnit(ix(0.3), iz0 + 0.35, 0, 2.0, 'mailbag'); cupboard(ix(0.75), iz0 + 0.35, 0, 'desk', 0x7a5236, 1.4, 1.0);
    crate(ix1 - 0.5, iz1 - 0.6, 0.65, 'mailbag'); crate(ix0 + 0.5, iz1 - 0.6, 0.65, 'crate');
    cont('board', ix0 + 0.4, 0, null, 'Notice Board', 1.2); L.box('wood', 0.05, 0.9, 1.3, ix0 + 0.03, 1.7, 0, 0x9a7048);
    b.stove = stove(ix1 - 0.6, iz(0.3), -Math.PI / 2).id;
  } else if (t === 'garage') {
    // cute little car
    const cx = ix(0.4), cz = 0;
    L.box('plastic', 1.6, 0.6, 3.0, cx, FLOOR + 0.55, cz, 0x2e86c1, { round: 0.25 });
    L.box('plastic', 1.4, 0.55, 1.6, cx, FLOOR + 1.05, cz - 0.2, 0x2e86c1, { round: 0.25 });
    L.box('glass', 1.3, 0.4, 1.5, cx, FLOOR + 1.08, cz - 0.2, 0xffffff, { round: 0.1 });
    for (const ox of [-0.75, 0.75]) for (const oz of [-0.95, 0.95]) L.cyl('flat', 0.3, 0.3, 0.22, cx + ox, FLOOR + 0.3, cz + oz, 0x222222, { rz: Math.PI / 2, seg: 14 });
    col(cx - 0.85, cz - 1.5, cx + 0.85, cz + 1.5, 1.3);
    L.box('wood', 0.7, 0.9, 1.8, ix1 - 0.4, FLOOR + 0.45, 0, 0x9a7048); col(ix1 - 0.75, -0.9, ix1 - 0.05, 0.9, 0.95);
    cont('bench', ix1 - 0.95, 0, null, 'Workbench', 0.9);
    crate(ix1 - 0.5, iz0 + 0.5, 0.7, 'toolbox'); buildBarrel(L, ix0 + 0.5, FLOOR, iz0 + 0.5, 0x9c3b2e); col(ix0 + 0.15, iz0 + 0.15, ix0 + 0.85, iz0 + 0.85, 0.9);
  } else if (t === 'townhall') {
    for (let r = 0; r < 3; r++) for (const s of [-1, 1]) { const z = iz(0.25) + r * 1.3; L.box('wood', 2.2, 0.45, 0.45, s * 1.6, FLOOR + 0.25, z, 0x7a5236); L.box('wood', 2.2, 0.5, 0.08, s * 1.6, FLOOR + 0.65, z - 0.2, 0x6a4630); col(s * 1.6 - 1.1, z - 0.25, s * 1.6 + 1.1, z + 0.25, 0.5); }
    cupboard(ix0 + 0.35, iz(0.3), Math.PI / 2, 'desk', 0x6a4630, 1.4, 1.1); cupboard(ix1 - 0.35, iz(0.3), -Math.PI / 2, 'cupboard', 0x6a4630, 1.4, 1.8);
    cont('board', 0, iz0 + 0.5, null, 'Notice Board', 1.2); L.box('wood', 1.6, 1.0, 0.05, 0, 1.7, iz0 + 0.03, 0x9a7048);
    b.stove = stove(ix1 - 0.6, iz1 - 1.2, -Math.PI / 2).id;
  } else if (t === 'ranger') {
    // the radio desk (objective)
    const rx = ix(0.35), rz = iz0 + 0.45;
    L.box('wood', 2.0, 0.08, 0.8, rx, FLOOR + 0.8, rz, 0x6a4630); for (const ox of [-0.9, 0.9]) L.box('wood', 0.08, 0.8, 0.75, rx + ox, FLOOR + 0.4, rz, 0x5a3a26);
    col(rx - 1.0, rz - 0.4, rx + 1.0, rz + 0.4, 0.85);
    const [wx, wz] = toWorld(b, rx, rz + 0.55);
    world.radio = { x: wx, y: FLOOR + 1.0, z: wz, building: b.id, parts: { antenna: false, battery: false, crystal: false }, called: false, local: [rx, rz] };
    // radio set as separate mesh for glow
    const rb = new MeshBuilder();
    rb.box('metal', 1.0, 0.5, 0.45, 0, 0.25, 0, 0x5d6b5a, { round: 0.04 });
    rb.box('flat', 0.4, 0.2, 0.02, -0.2, 0.3, 0.23, 0x1d2a1d);
    for (let i = 0; i < 3; i++) rb.cyl('metal', 0.045, 0.045, 0.05, 0.15 + i * 0.12, 0.2, 0.24, 0xdddddd, { rx: Math.PI / 2, seg: 10 });
    rb.cyl('metal', 0.08, 0.08, 0.05, 0.3, 0.36, 0.24, 0xd4a537, { rx: Math.PI / 2, seg: 14 });
    rb.box('flat', 0.3, 0.12, 0.25, 0.65, 0.06, 0.05, 0x2a2a2a, { round: 0.03 });
    const radioMesh = rb.build();
    const [rwx, rwz] = toWorld(b, rx, rz);
    radioMesh.position.set(rwx, FLOOR + 0.84, rwz); radioMesh.rotation.y = b.rot;
    world.group.add(radioMesh);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.18), new THREE.MeshBasicMaterial({ color: 0x0b1a0b }));
    screen.position.set(-0.2, 0.3, 0.235); radioMesh.add(screen);
    world.radio.mesh = radioMesh; world.radio.screen = screen;
    cupboard(ix1 - 0.35, iz(0.35), -Math.PI / 2, 'locker', 0x4f6b54, 1.0, 1.9);
    bed(ix0 + 0.65, iz1 - 1.6, 0);
    table(ix(0.65), iz(0.6)); chair(ix(0.65), iz(0.6) - 0.7, 0);
    b.stove = stove(ix1 - 0.6, iz1 - 0.9, -Math.PI / 2).id;
    frame(ix(0.75), iz0 + 0.01, 0, 1.0, 0.7);
  }
}

// ---------------- ground & surroundings ----------------
function makeGround(world) {
  // What you see wherever you dig down to the ground: trodden, packed snow with the cobbled streets faintly showing through.
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  const S = 1024 / WORLD;
  g.fillStyle = '#c8d2df'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) { const v = 185 + Math.random() * 40; g.fillStyle = `rgba(${v - 8},${v},${v + 14},0.35)`; g.beginPath(); g.ellipse(Math.random() * 1024, Math.random() * 1024, 4 + Math.random() * 10, 3 + Math.random() * 7, Math.random() * 3, 0, 7); g.fill(); }
  // streets under the snow
  g.fillStyle = 'rgba(120,128,142,0.28)';
  g.fillRect((64 - 6) * S, 0, 12 * S, 1024); g.fillRect(0, (64 - 6) * S, 1024, 12 * S);
  g.beginPath(); g.arc(64 * S, 64 * S, 12 * S, 0, 7); g.fill();
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024;
    const onStreet = Math.abs(x / S - 64) < 6 || Math.abs(y / S - 64) < 6 || Math.hypot(x / S - 64, y / S - 64) < 12;
    if (!onStreet) continue;
    g.fillStyle = `rgba(${105 + Math.random() * 30},${112 + Math.random() * 30},${128 + Math.random() * 30},0.3)`;
    g.beginPath(); g.roundRect(x, y, 5, 4, 2); g.fill();
  }
  // boot prints and sparkle
  for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(Math.random() * 1024, Math.random() * 1024, 1.5, 1.5); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  // a faint cold glow, like the tunnel walls, so a dug-out floor isn't a black hole in the shade
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, emissive: 0x2a3d5c, emissiveIntensity: 0.75 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD), mat);
  m.rotation.x = -Math.PI / 2; m.position.set(WORLD / 2, 0, WORLD / 2); m.receiveShadow = true;
  world.ground = m;
  return m;
}
export function outerHeight(x, z, H) {
  const cx = clamp(x, 0, WORLD), cz = clamp(z, 0, WORLD);
  const d = Math.hypot(x - cx, z - cz);
  const h = H(cx, cz);
  return h + Math.min(18, d * d * 0.004) + Math.sin(x * 0.05) * Math.cos(z * 0.04) * Math.min(3, d * 0.05);
}
function makeOuterTerrain(H) {
  const R = 256, N = 80;
  const geo = new THREE.PlaneGeometry(R * 2 + WORLD, R * 2 + WORLD, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + WORLD / 2, z = pos.getZ(i) + WORLD / 2;
    const inside = x > 0.5 && x < WORLD - 0.5 && z > 0.5 && z < WORLD - 0.5;
    const y = inside ? -3 : outerHeight(x, z, H);
    pos.setY(i, y);
    col[i * 3] = 0.95; col[i * 3 + 1] = 0.97; col[i * 3 + 2] = 1.0;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  m.position.set(WORLD / 2, 0, WORLD / 2); m.receiveShadow = true;
  return m;
}
function makeMountains(rng) {
  const b = new MeshBuilder();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rng.range(-0.1, 0.1), r = rng.range(230, 300);
    const h = rng.range(55, 120), w = rng.range(60, 110);
    const geo = new THREE.ConeGeometry(w, h, 7, 3);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { if (p.getY(k) < h / 2 - 1) { p.setX(k, p.getX(k) * (0.85 + Math.random() * 0.3)); p.setZ(k, p.getZ(k) * (0.85 + Math.random() * 0.3)); } }
    const g2 = geo.toNonIndexed(); g2.computeVertexNormals();
    b.geo('flat', g2, (c, x, y, z, nx, ny) => { const snowLine = y > -h * 0.15 || ny > 0.55; c.setRGB(snowLine ? 0.9 : 0.55, snowLine ? 0.93 : 0.6, snowLine ? 1.0 : 0.72); }, 64 + Math.cos(a) * r, h / 2 - 5, 64 + Math.sin(a) * r, 0, rng.range(0, 6), 0);
  }
  const grp = b.build({ cast: false, receive: false });
  return grp;
}
