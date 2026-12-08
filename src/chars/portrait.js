// Renders head-and-shoulders portraits of crooks (for HUD crew icons and the Crew Lineup).
import * as THREE from 'three';
import { buildCharacter } from './build.js';

const cache = new Map();
let scene, cam, rt, px, size = 160;
function setup() {
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a94a8, 1.5));
  const d = new THREE.DirectionalLight(0xfff2e0, 2.0); d.position.set(1.5, 2.5, 3); scene.add(d);
  cam = new THREE.PerspectiveCamera(26, 1, 0.05, 20);
  rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
  px = new Uint8Array(size * size * 4);
}
export function portrait(renderer, def, full = false) {
  const key = def.id + (full ? 'F' : '');
  if (cache.has(key)) return cache.get(key);
  if (!scene) setup();
  const rig = buildCharacter(def);
  rig.update(0.016, { speed: 0, grounded: true, action: 'idle' });
  rig.neck.rotation.set(0, 0, 0); rig.setExpression(full ? 'happy' : 'normal');
  scene.add(rig.root);
  rig.root.rotation.y = 0.35;
  if (full) { cam.position.set(0.9, 1.15, 3.6); cam.lookAt(0, 0.78, 0); }
  else { cam.position.set(0.45, 1.42, 1.75); cam.lookAt(0, 1.22, 0); }
  const prevT = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(scene, cam);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
  renderer.setRenderTarget(prevT); renderer.setClearColor(0x000000, 1);
  scene.remove(rig.root); rig.dispose();
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
  g.putImageData(img, 0, 0);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
