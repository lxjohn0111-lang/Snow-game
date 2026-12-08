import * as THREE from 'three';
import { generateVillage } from './world/village.js';
import { Atmosphere } from './world/sky.js';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 900);
const t0 = performance.now();
const world = generateVillage(12345, {});
const t1 = performance.now();
world.snow.buildAll();
const t2 = performance.now();
scene.add(world.group);
const atm = new Atmosphere(scene);
window.__stats = { gen: t1 - t0, mesh: t2 - t1 };
const q = new URLSearchParams(location.search);
const view = q.get('view') || 'over';
const b = world.buildings.find(b => b.type === (q.get('b') || 'store'));
if (view === 'over') { cam.position.set(64, 40, 140); cam.lookAt(64, 0, 64); }
else if (view === 'street') { cam.position.set(b.x + 14, 6, b.z + 8); cam.lookAt(b.x, 3, b.z); }
else if (view === 'inside') { cam.position.set(world.spawn.x, 1.2, world.spawn.z); cam.rotation.set(0, world.spawn.yaw + (+q.get('yaw') || 0), 0, 'YXZ'); }
else if (view === 'tunnel') {
  const x = b.x + 8, z = b.z;
  for (let i = 0; i < 20; i++) world.snow.carve(x - i * 0.5, 1.2, z, 1.3);
  world.snow.carve(x, 1.2, z, 2.0);
  world.snow.update(0, 0, 999);
  cam.position.set(x + 0.5, 1.3, z); cam.lookAt(x - 5, 1.1, z);
}
atm.time01 = +(q.get('t') || 0.3); atm.storm = +(q.get('storm') || 0);
let last = performance.now();
let frames = 0;
function loop() {
  const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  atm.update(dt, now / 1000, cam.position, 1);
  renderer.render(scene, cam);
  frames++;
  window.__stats.frames = frames; window.__stats.calls = renderer.info.render.calls; window.__stats.tris = renderer.info.render.triangles;
  requestAnimationFrame(loop);
}
loop();
