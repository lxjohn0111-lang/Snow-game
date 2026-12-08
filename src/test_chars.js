import * as THREE from 'three';
import { ROSTER } from './chars/roster.js';
import { buildCharacter } from './chars/build.js';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#b9c9dc');
scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x7f8ba5, 1.1));
const sun = new THREE.DirectionalLight(0xfff3e0, 1.9); sun.position.set(3, 6, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 }); scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0xeef3fa, roughness: 0.9 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const q = new URLSearchParams(location.search);
const start = +(q.get('start') || 0), n = +(q.get('n') || 14), cols = +(q.get('cols') || 7);
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100);
const rigs = [];
const list = ROSTER.slice(start, start + n);
list.forEach((d, i) => {
  const r = buildCharacter(d);
  const cx = (i % cols) - (cols - 1) / 2, row = Math.floor(i / cols);
  r.root.position.set(cx * 1.05, 0, -row * 1.6);
  r.root.rotation.y = +(q.get('ry') || 0);
  scene.add(r.root); rigs.push(r);
});
const rows = Math.ceil(list.length / cols);
const zoom = +(q.get('zoom') || 1);
cam.position.set(0, 2.2 * zoom, 7.5 * zoom + rows * 0.6); cam.lookAt(0, 0.65, -(rows - 1) * 0.8);
const act = q.get('act') || 'idle';
let last = performance.now(), frames = 0;
window.__stats = {};
function loop() {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  for (const r of rigs) r.update(dt, { speed: +(q.get('speed') || 0), grounded: true, action: act, cold: +(q.get('cold') || 0) });
  renderer.render(scene, cam); frames++; window.__stats.frames = frames; window.__stats.calls = renderer.info.render.calls;
  requestAnimationFrame(loop);
}
loop();
