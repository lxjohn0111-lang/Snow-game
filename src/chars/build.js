// Builds a rigged, animated chibi crook from a roster definition.
// Joints are sphere-capped capsules whose pivots sit *inside* the torso / pelvis, so limbs never show gaps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { paintFace } from './face.js';

const HEAD_R = 0.3;
const FACE_CACHE = new Map();
const TEX_CACHE = new Map();

// ---------- small texture helpers ----------
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, rep = false) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function shade(h, f) { const [r, g, b] = hexToRgb(h); return `rgb(${Math.min(255, r * f) | 0},${Math.min(255, g * f) | 0},${Math.min(255, b * f) | 0})`; }
function noiseFill(g, w, h, col, amt = 0.08, n = 1400, size = 3) {
  g.fillStyle = col; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * amt})` : `rgba(255,255,255,${Math.random() * amt})`;
    g.fillRect(Math.random() * w, Math.random() * h, size * (0.5 + Math.random()), 1 + Math.random() * 1.5);
  }
}
function cached(key, fn) { if (!TEX_CACHE.has(key)) TEX_CACHE.set(key, fn()); return TEX_CACHE.get(key); }
function knitTex(c1, c2 = null, stripes = false) {
  return cached('knit' + c1 + c2 + stripes, () => {
    const c = cv(256, 128), g = c.getContext('2d');
    for (let y = 0; y < 128; y += 16) {
      const col = stripes && c2 && ((y / 16) | 0) % 2 ? c2 : c1;
      g.fillStyle = col; g.fillRect(0, y, 256, 16);
    }
    for (let x = 0; x < 256; x += 8) { g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x, 0, 2, 128); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 4, 0, 2, 128); }
    for (let y = 0; y < 128; y += 4) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(0, y, 256, 1); }
    return tex(c, true);
  });
}
function furTex(col) {
  return cached('fur' + col, () => {
    const c = cv(128, 128), g = c.getContext('2d');
    g.fillStyle = col; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 700; i++) {
      const x = Math.random() * 128, y = Math.random() * 128, r = 2 + Math.random() * 5;
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.10)';
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    return tex(c, true);
  });
}
function plaidTex(c1, c2) {
  return cached('plaid' + c1 + c2, () => {
    const c = cv(128, 128), g = c.getContext('2d');
    g.fillStyle = c1; g.fillRect(0, 0, 128, 128);
    g.globalAlpha = 0.55; g.fillStyle = c2;
    for (let i = 0; i < 128; i += 32) { g.fillRect(i, 0, 12, 128); g.fillRect(0, i, 128, 12); }
    g.globalAlpha = 0.25; g.fillStyle = '#ffffff';
    for (let i = 20; i < 128; i += 32) { g.fillRect(i, 0, 2, 128); g.fillRect(0, i, 128, 2); }
    g.globalAlpha = 1;
    return tex(c, true);
  });
}
function stripeTex(c1, c2, n = 8, horizontal = true) {
  return cached('str' + c1 + c2 + n + horizontal, () => {
    const c = cv(64, 64), g = c.getContext('2d');
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? c2 : c1; if (horizontal) g.fillRect(0, i * 64 / n, 64, 64 / n + 1); else g.fillRect(i * 64 / n, 0, 64 / n + 1, 64); }
    return tex(c, true);
  });
}
function dotsTex(c1, c2) {
  return cached('dots' + c1 + c2, () => {
    const c = cv(64, 64), g = c.getContext('2d');
    g.fillStyle = c1; g.fillRect(0, 0, 64, 64); g.fillStyle = c2;
    for (let y = 0; y < 64; y += 16) for (let x = 0; x < 64; x += 16) { g.beginPath(); g.arc(x + ((y / 16) % 2) * 8 + 4, y + 8, 3.2, 0, 7); g.fill(); }
    return tex(c, true);
  });
}
function fabric(col) {
  return cached('fab' + col, () => { const c = cv(128, 128), g = c.getContext('2d'); noiseFill(g, 128, 128, col, 0.07, 900, 3); return tex(c, true); });
}

// Torso texture: u wraps around the body (front at u=0.5), v from hem (bottom) to neck (top)
function jacketTexture(d) {
  const J = d.jacket, S = d.shirt || { pattern: 'plain', c1: '#ffffff' };
  const W = 512, H = 256, c = cv(W, H), g = c.getContext('2d');
  const base = J.color;
  noiseFill(g, W, H, base, 0.06, 2500, 4);
  const F = 256;
  const shirtFill = (x0, x1, y0, y1) => {
    g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
    g.fillStyle = S.c1; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (S.pattern === 'stripes') { g.fillStyle = S.c2; for (let y = y0; y < y1; y += 22) g.fillRect(x0, y, x1 - x0, 11); }
    if (S.pattern === 'tie') { g.fillStyle = S.c2; g.beginPath(); g.moveTo(F - 9, y0); g.lineTo(F + 9, y0); g.lineTo(F + 14, y0 + 120); g.lineTo(F, y0 + 140); g.lineTo(F - 14, y0 + 120); g.fill(); g.fillStyle = shade(S.c2, 0.75); g.fillRect(F - 11, y0, 22, 14); }
    if (S.pattern === 'turtle') { g.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = x0; x < x1; x += 7) g.fillRect(x, y0, 2, y1 - y0); }
    g.restore();
  };
  const t = J.type;
  // quilting for puffy things
  if (['puffer', 'vest', 'parka'].includes(t)) {
    for (let y = 30; y < H; y += 44) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, y, W, 4); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, y + 4, W, 6); }
  }
  if (t === 'plaid') { g.globalAlpha = 0.55; g.fillStyle = J.c2; for (let i = 0; i < W; i += 48) g.fillRect(i, 0, 16, H); for (let i = 0; i < H; i += 48) g.fillRect(0, i, W, 16); g.globalAlpha = 0.2; g.fillStyle = '#fff'; for (let i = 30; i < W; i += 48) g.fillRect(i, 0, 3, H); for (let i = 30; i < H; i += 48) g.fillRect(0, i, W, 3); g.globalAlpha = 1; }
  if (t === 'cardigan' || t === 'turtle') { for (let x = 0; x < W; x += 8) { g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(x, 0, 2, H); } }
  if (t === 'furcoat') { for (let i = 0; i < 1600; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.1)'; g.beginPath(); g.arc(Math.random() * W, Math.random() * H, 3 + Math.random() * 6, 0, 7); g.fill(); } }
  if (t === 'velvet') { const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(255,255,255,0.0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0.0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  if (t === 'denim' || J.denim) { g.strokeStyle = 'rgba(230,160,60,0.8)'; g.setLineDash([6, 5]); g.lineWidth = 2; for (const x of [F - 80, F + 80, 60, W - 60]) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x, H - 10); g.stroke(); } g.beginPath(); g.moveTo(0, 170); g.lineTo(W, 170); g.stroke(); g.setLineDash([]); }
  if (t === 'overalls') { // sweater with denim bib
    noiseFill(g, W, H, J.c2, 0.06, 1500, 4);
    for (let x = 0; x < W; x += 8) { g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(x, 0, 2, H); }
    g.fillStyle = J.color; g.fillRect(0, H - 70, W, 70);
    g.beginPath(); g.roundRect(F - 70, 70, 140, 130, 12); g.fill();
    g.fillRect(F - 66, 0, 20, 80); g.fillRect(F + 46, 0, 20, 80); g.fillRect(F - 66 - 256, 0, 20, H); g.fillRect(F + 46 + 220 - 512 + 256, 0, 20, H);
    g.fillRect(40, 0, 20, H - 60); g.fillRect(W - 60, 0, 20, H - 60);
    g.fillStyle = '#e0b040'; for (const x of [F - 56, F + 56]) { g.beginPath(); g.arc(x, 82, 8, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(230,160,60,0.8)'; g.setLineDash([5, 4]); g.lineWidth = 2; g.strokeRect(F - 40, 110, 80, 50); g.setLineDash([]);
  }
  // fronts
  const vneck = ['peacoat', 'velvet', 'trench', 'furcoat', 'cardigan', 'bellhop'].includes(t);
  if (J.open || t === 'vest' && false) {
    shirtFill(F - 40, F + 40, 0, H);
    g.fillStyle = shade(base, 0.65); g.fillRect(F - 44, 0, 6, H); g.fillRect(F + 38, 0, 6, H);
  } else if (vneck) {
    g.save(); g.beginPath(); g.moveTo(F - 62, 0); g.lineTo(F + 62, 0); g.lineTo(F, 120); g.closePath(); g.clip(); shirtFill(F - 70, F + 70, 0, 140); g.restore();
    g.strokeStyle = shade(base, 0.6); g.lineWidth = 6; g.beginPath(); g.moveTo(F - 62, 0); g.lineTo(F, 120); g.lineTo(F + 62, 0); g.stroke();
    // lapels
    g.fillStyle = shade(base, 1.15); g.beginPath(); g.moveTo(F - 62, 0); g.lineTo(F - 100, 0); g.lineTo(F - 30, 110); g.lineTo(F - 10, 112); g.fill();
    g.beginPath(); g.moveTo(F + 62, 0); g.lineTo(F + 100, 0); g.lineTo(F + 30, 110); g.lineTo(F + 10, 112); g.fill();
  } else if (t !== 'overalls' && t !== 'turtle' && t !== 'furcoat') {
    g.fillStyle = J.zip || '#b9bec6'; g.fillRect(F - 3, 0, 6, H);
    for (let y = 4; y < H; y += 8) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(F - 6, y, 12, 2); }
    g.fillStyle = J.zip || '#cfd3da'; g.beginPath(); g.roundRect(F - 7, 6, 14, 26, 4); g.fill();
  }
  if (t === 'peacoat' || t === 'bellhop') {
    g.fillStyle = t === 'bellhop' ? J.c2 : shade(base, 0.5);
    for (const sx of [-34, 34]) for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(F + sx, 135 + i * 36, 8, 0, 7); g.fill(); }
    if (t === 'bellhop') { g.fillStyle = J.c2; g.fillRect(0, 8, W, 8); g.fillRect(0, H - 16, W, 8); }
  }
  if (t === 'trench') { g.fillStyle = J.c2; g.fillRect(0, 118, W, 22); g.fillStyle = '#c9a54a'; g.fillRect(F + 40, 116, 26, 26); g.fillStyle = J.c2; g.fillRect(F + 46, 122, 14, 14);
    g.fillStyle = shade(base, 0.55); for (const sx of [-30, 30]) for (let i = 0; i < 2; i++) { g.beginPath(); g.arc(F + sx, 170 + i * 34, 7, 0, 7); g.fill(); } }
  if (t === 'cardigan') { g.fillStyle = J.c2; g.fillRect(F - 46, 0, 10, H); g.fillRect(F + 36, 0, 10, H); g.fillRect(0, H - 22, W, 22); g.fillStyle = '#efe6d8'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(F - 41, 60 + i * 45, 6, 0, 7); g.fill(); } }
  if (t === 'duffle') { g.fillStyle = '#e8dcc0'; for (let i = 0; i < 3; i++) { g.beginPath(); g.roundRect(F + 8, 60 + i * 55, 34, 11, 5); g.fill(); g.strokeStyle = '#4a3a2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(F - 20, 65 + i * 55); g.lineTo(F + 10, 65 + i * 55); g.stroke(); } }
  if (t === 'hoodie') { g.fillStyle = shade(base, 0.85); g.beginPath(); g.roundRect(F - 85, 20, 170, 75, 18); g.fill(); g.strokeStyle = shade(base, 0.6); g.lineWidth = 4; g.stroke(); g.fillStyle = J.c2 || shade(base, 0.8); g.fillRect(0, 0, W, 16); }
  if (t === 'varsity') { g.fillStyle = J.c2; for (const y of [6, 20]) g.fillRect(0, y, W, 6); g.fillStyle = J.c2; g.fillRect(F - 3, 0, 6, H); }
  if (t === 'jumpsuit' || t === 'coverall') { g.fillStyle = shade(base, 0.8); g.fillRect(F - 110, 30, 50, 40); g.fillRect(F + 60, 30, 50, 40); }
  if (t === 'tracksuit') { g.fillStyle = J.c2; g.fillRect(F + 50, 150, 14, 60); g.fillRect(F + 66, 150, 14, 60); g.fillRect(0, 0, W, 10); }
  if (t === 'bomber') { g.fillStyle = shade(base, 0.7); g.fillRect(0, 0, W, 18); g.strokeStyle = shade(base, 0.7); g.lineWidth = 3; g.beginPath(); g.moveTo(F + 50, 180); g.lineTo(F + 110, 180); g.stroke(); }
  if (['puffer', 'parka', 'denim', 'leather', 'jumpsuit', 'coverall', 'plaid', 'bomber'].includes(t)) { // hand pockets
    g.strokeStyle = shade(base, 0.6); g.lineWidth = 4;
    for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(F + sx * 70, 38); g.lineTo(F + sx * 100, 95); g.stroke(); }
  }
  if (J.studs) { g.fillStyle = '#d8dde4'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(F - 60 - (i % 3) * 14, 160 + ((i / 3) | 0) * 16, 4, 0, 7); g.fill(); g.beginPath(); g.arc(F + 60 + (i % 3) * 14, 160 + ((i / 3) | 0) * 16, 4, 0, 7); g.fill(); } }
  // patches
  const px = F + 82, py = 150;
  if (J.patch === 'star') { g.fillStyle = '#f2c94c'; g.beginPath(); g.arc(px, py, 26, 0, 7); g.fill(); g.fillStyle = '#c0392b'; starPath(g, px, py, 18); g.fill(); }
  if (J.patch === 'num77') { g.fillStyle = '#f4f4f4'; g.fillRect(px - 40, py - 22, 80, 44); g.fillStyle = '#222'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('#77', px, py + 2); }
  if (J.patch === 'wrench') { g.fillStyle = '#f4f4f4'; g.beginPath(); g.ellipse(px, py, 36, 24, 0, 0, 7); g.fill(); g.strokeStyle = '#3e6b9a'; g.lineWidth = 7; g.beginPath(); g.moveTo(px - 18, py + 10); g.lineTo(px + 14, py - 8); g.stroke(); g.beginPath(); g.arc(px + 18, py - 10, 8, 0, 7); g.stroke(); }
  if (J.patch === 'bolt') { g.fillStyle = '#f2d04a'; g.beginPath(); g.moveTo(px - 4, py - 28); g.lineTo(px + 14, py - 28); g.lineTo(px + 2, py - 4); g.lineTo(px + 16, py - 4); g.lineTo(px - 12, py + 30); g.lineTo(px - 2, py + 4); g.lineTo(px - 16, py + 4); g.fill(); }
  if (J.patch === 'R') { g.fillStyle = J.c2; g.font = '64px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = '#2a1a14'; g.strokeText('R', F - 90, 140); g.fillText('R', F - 90, 140); }
  // crew logo on the back: a snowflake in a circle
  if (!['overalls', 'furcoat'].includes(t)) {
    const bx = 0, by = 130;
    for (const ox of [0, W]) {
      g.save(); g.translate(bx + ox, by); g.globalAlpha = 0.85;
      g.fillStyle = shade(base, 0.72); g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 6; g.lineCap = 'round';
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 28, Math.sin(a) * 28); g.stroke(); g.beginPath(); g.moveTo(Math.cos(a) * 16, Math.sin(a) * 16); g.lineTo(Math.cos(a + 0.5) * 24, Math.sin(a + 0.5) * 24); g.stroke(); }
      g.restore();
    }
  }
  // hem shading
  const gr = g.createLinearGradient(0, H - 30, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = gr; g.fillRect(0, H - 30, W, 30);
  return tex(c);
}
function starPath(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); }
function sackTex() {
  return cached('sack', () => { const c = cv(256, 128), g = c.getContext('2d'); noiseFill(g, 256, 128, '#c9a874', 0.1, 900, 4); g.fillStyle = '#5a3e22'; g.font = '70px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 64, 70); g.fillText('$', 192, 70); return tex(c); });
}

// ---------- geometry helpers ----------
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), SC = new THREE.Vector3();
function place(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}
// remove triangles whose centroid satisfies cut(x,y,z)
function cutGeo(geo, cut) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, keep = [];
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    if (!cut(cx, cy, cz)) keep.push(i);
  }
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name], n = a.itemSize, arr = new Float32Array(keep.length * 3 * n);
    keep.forEach((i, k) => { for (let v = 0; v < 3; v++) for (let c = 0; c < n; c++) arr[(k * 3 + v) * n + c] = a.array[(i + v) * n + c]; });
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  return out;
}
// merge sibling meshes sharing a material (keeps pivot sub-groups intact)
function mergeChildren(group) {
  const byMat = new Map();
  for (const ch of group.children.slice()) {
    if (!ch.isMesh || ch.userData.keep) continue;
    ch.updateMatrix();
    let g = ch.geometry.index ? ch.geometry.toNonIndexed() : ch.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(ch.matrix);
    if (!byMat.has(ch.material)) byMat.set(ch.material, []);
    byMat.get(ch.material).push(g);
    group.remove(ch);
  }
  for (const [mat, list] of byMat) {
    const merged = mergeGeometries(list, false);
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }
}

// ---------- the builder ----------
export function buildCharacter(d, opts = {}) {
  const mats = [];
  const std = (o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.78, metalness: 0 }, o)); mats.push(m); return m; };
  const skinMat = std({ color: d.skin, roughness: d.hair.style === 'bald' ? 0.35 : 0.6 });
  const jacketMat = std({ map: jacketTexture(d), roughness: d.jacket.type === 'leather' ? 0.38 : d.jacket.type === 'velvet' ? 0.5 : 0.82, metalness: d.jacket.type === 'leather' ? 0.1 : 0 });
  const J = d.jacket, t = J.type;
  // sleeves
  let sleeveMap = fabric(J.color), sleeveColor = '#ffffff';
  if (t === 'vest' || t === 'overalls') { const S = d.shirt; sleeveMap = S.pattern === 'stripes' ? stripeTex(S.c1, S.c2, 10) : t === 'overalls' ? knitTex(J.c2) : fabric(S.c1); }
  if (t === 'plaid') sleeveMap = plaidTex(J.color, J.c2);
  if (t === 'cardigan' || t === 'turtle') sleeveMap = knitTex(J.color);
  if (t === 'varsity') sleeveMap = fabric(J.c2);
  if (t === 'tracksuit') sleeveMap = stripeTex(J.color, J.c2, 10, false);
  if (t === 'furcoat') sleeveMap = furTex(J.color);
  const sleeveMat = std({ map: sleeveMap, color: sleeveColor, roughness: t === 'leather' ? 0.4 : 0.85 });
  if (t === 'tracksuit') { sleeveMap.repeat && 0; }
  const pantsMat = std({ map: d.pantStripe ? stripeTex(d.pants, d.pants, 2, false) : fabric(d.pants), roughness: 0.9 });
  const bootMat = std({ color: d.boots.color, roughness: 0.55 });
  const soleMat = std({ color: '#2a2420', roughness: 0.8 });
  const furCol = (J.fur || d.boots.fur || '#f2ede2');
  const furMat = std({ map: furTex(d.boots.fur || '#f2ede2'), roughness: 1 });
  const coatFurMat = std({ map: furTex(furCol), roughness: 1 });
  const mittMat = std({ map: knitTex(d.mitts), roughness: 0.95 });
  const mittMatL = d.mittsL ? std({ map: knitTex(d.mittsL), roughness: 0.95 }) : mittMat;
  const hairMat = std({ color: d.hair.color, roughness: d.hair.style === 'slick' ? 0.28 : 0.72 });
  const goldMat = std({ color: '#f2c230', roughness: 0.25, metalness: 0.9 });
  const silverMat = std({ color: '#dfe3ea', roughness: 0.25, metalness: 0.9 });
  const darkGloss = std({ color: '#121418', roughness: 0.12, metalness: 0.4 });

  const bw = d.body?.w || 1, bh = d.body?.h || 1;
  const root = new THREE.Group(); root.name = 'char';
  const body = new THREE.Group(); root.add(body);
  body.scale.set(bw, bh, Math.min(1.12, 0.92 + bw * 0.1));

  // ---- legs (pivots inside pelvis) ----
  const legs = [];
  for (const s of [1, -1]) { // s=+1 → character's left (+x)
    const leg = new THREE.Group(); leg.position.set(s * 0.1, 0.46, 0); body.add(leg);
    const legLen = 0.24;
    place(leg, new THREE.CapsuleGeometry(0.088, legLen, 6, 14), pantsMat, 0, -legLen / 2, 0);
    // boot: rounded body + toe + sole + fur cuff
    place(leg, new RoundedBoxGeometry(0.19, 0.15, 0.27, 3, 0.065), bootMat, 0, -0.38, 0.035);
    place(leg, new THREE.SphereGeometry(0.1, 14, 10), bootMat, 0, -0.395, 0.12, 0, 0, 0, 0.95, 0.62, 0.9);
    place(leg, new RoundedBoxGeometry(0.2, 0.045, 0.3, 2, 0.02), soleMat, 0, -0.448, 0.04);
    if (d.boots.fur) place(leg, new THREE.TorusGeometry(0.088, 0.042, 10, 20), furMat, 0, -0.3, 0.005, Math.PI / 2);
    else place(leg, new THREE.TorusGeometry(0.09, 0.022, 8, 20), bootMat, 0, -0.31, 0.005, Math.PI / 2);
    legs.push(leg);
  }
  // ---- torso ----
  const torso = new THREE.Group(); torso.position.set(0, 0.42, 0); body.add(torso);
  const long = ['trench', 'parka', 'furcoat', 'duffle'].includes(t);
  const puffy = ['puffer', 'vest', 'parka'].includes(t);
  const prof = long
    ? [[0.001, -0.2], [0.27, -0.2], [0.29, -0.17], [0.272, -0.05], [0.258, 0.08], [0.255, 0.2], [0.245, 0.3], [0.222, 0.37], [0.18, 0.42], [0.125, 0.455], [0.001, 0.47]]
    : [[0.001, -0.08], [0.222, -0.08], [0.25, -0.05], [0.262, 0.03], [0.264, 0.13], [0.257, 0.23], [0.245, 0.3], [0.222, 0.37], [0.18, 0.42], [0.125, 0.455], [0.001, 0.47]];
  const pts = [];
  for (let i = 0; i < prof.length - 1; i++) { // resample for puffer bulges
    const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
    for (let k = 0; k < 4; k++) {
      const f = k / 4, y = y0 + (y1 - y0) * f;
      let r = r0 + (r1 - r0) * f;
      if (puffy && i > 0 && i < prof.length - 3) r *= 1 + 0.032 * Math.abs(Math.sin((y + 0.1) / 0.085 * Math.PI));
      if (t === 'furcoat' && i > 0) r *= 1.04;
      pts.push(new THREE.Vector2(r, y));
    }
  }
  pts.push(new THREE.Vector2(prof[prof.length - 1][0], prof[prof.length - 1][1]));
  const torsoGeo = new THREE.LatheGeometry(pts, 36, Math.PI, Math.PI * 2);
  place(torso, torsoGeo, jacketMat, 0, 0, 0, 0, 0, 0, 1, 1, 0.86);
  // hem band
  const hemY = long ? -0.19 : -0.07, hemR = long ? 0.272 : 0.228;
  const hemMat = std({ color: t === 'varsity' ? J.c2 : J.c2 || J.color, map: (t === 'bomber' || t === 'varsity' || t === 'hoodie') ? knitTex(t === 'varsity' ? J.c2 : (J.c2 || J.color)) : fabric(J.color), roughness: 0.85 });
  if (t === 'furcoat' || t === 'shearling') place(torso, new THREE.TorusGeometry(hemR, 0.04, 10, 32), coatFurMat, 0, hemY, 0, Math.PI / 2, 0, 0, 1, 0.86, 1);
  else place(torso, new THREE.TorusGeometry(hemR, 0.025, 8, 32), hemMat, 0, hemY, 0, Math.PI / 2, 0, 0, 1, 0.86, 1);
  // collar / neck
  const furCollar = ['shearling', 'furcoat', 'denim'].includes(t) || (t === 'bomber' && J.fur);
  if (furCollar) {
    place(torso, new THREE.TorusGeometry(0.15, 0.075, 12, 26), coatFurMat, 0, 0.43, -0.01, Math.PI / 2 - 0.25, 0, 0, 1, 0.9, 1);
    place(torso, new THREE.SphereGeometry(0.09, 10, 8), coatFurMat, 0.12, 0.38, 0.12, 0, 0, 0, 1, 0.8, 0.6);
    place(torso, new THREE.SphereGeometry(0.09, 10, 8), coatFurMat, -0.12, 0.38, 0.12, 0, 0, 0, 1, 0.8, 0.6);
  } else if (t === 'turtle' || d.shirt?.pattern === 'turtle' && !J.open) {
    place(torso, new THREE.CylinderGeometry(0.125, 0.14, 0.12, 20), std({ map: knitTex(d.shirt.pattern === 'turtle' ? d.shirt.c1 : J.color) }), 0, 0.45, 0);
  } else if (!d.scarf) {
    place(torso, new THREE.TorusGeometry(0.14, 0.048, 10, 26), t === 'overalls' ? std({ map: knitTex(J.c2) }) : hemMat, 0, 0.44, 0, Math.PI / 2 - 0.2);
  }
  if (t === 'hoodie' || t === 'duffle' || J.hoodDown) {
    const hm = t === 'hoodie' ? std({ map: fabric(J.color) }) : std({ map: fabric(J.color) });
    place(torso, new THREE.SphereGeometry(0.2, 16, 12), hm, 0, 0.42, -0.17, 0.4, 0, 0, 1.1, 0.55, 0.75);
    if (t === 'hoodie') for (const s of [-1, 1]) place(torso, new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6), std({ color: '#f2f2f2' }), s * 0.05, 0.33, 0.22, 0.15);
  }
  if (t === 'overalls') for (const s of [-1, 1]) place(torso, new RoundedBoxGeometry(0.05, 0.42, 0.04, 2, 0.015), std({ map: fabric(J.color) }), s * 0.11, 0.26, 0.205 - 0.0, -0.18);
  if (t === 'duffle') for (let i = 0; i < 3; i++) place(torso, new THREE.CapsuleGeometry(0.014, 0.05, 4, 8), std({ color: '#efe2c4' }), 0.045, 0.27 - i * 0.12, 0.232, 0, 0, Math.PI / 2);
  // scarf
  if (d.scarf) {
    const sf = d.scarf;
    const smap = sf.dots ? dotsTex(sf.color, sf.c2) : sf.plaid ? plaidTex(sf.color, sf.c2) : sf.c2 ? stripeTex(sf.color, sf.c2, 6, false) : knitTex(sf.color);
    const sm = std({ map: smap, roughness: 0.95 });
    if (sf.bandana) {
      place(torso, new THREE.TorusGeometry(0.14, 0.045, 10, 24), sm, 0, 0.44, 0, Math.PI / 2 - 0.2);
      place(torso, new THREE.ConeGeometry(0.1, 0.16, 4), sm, 0, 0.33, 0.2, Math.PI - 0.25, Math.PI / 4, 0, 1, 1, 0.35);
    } else {
      place(torso, new THREE.TorusGeometry(0.15, 0.068, 12, 28), sm, 0, 0.43, 0, Math.PI / 2 - 0.2);
      place(torso, new RoundedBoxGeometry(0.1, sf.long ? 0.42 : 0.28, 0.045, 2, 0.02), sm, 0.08, sf.long ? 0.22 : 0.29, 0.215, -0.22, 0, 0.12);
      if (sf.long) place(torso, new RoundedBoxGeometry(0.1, 0.36, 0.045, 2, 0.02), sm, -0.09, 0.28, -0.2, 0.2, 0, -0.3);
    }
  }
  // chains / pearls / headphones (neck)
  const acc = new Set(d.acc || []);
  if (acc.has('chain') || acc.has('chainSilver')) {
    const cm = acc.has('chainSilver') ? silverMat : goldMat;
    place(torso, new THREE.TorusGeometry(0.17, 0.013, 6, 36), cm, 0, 0.36, 0.06, Math.PI / 2 - 0.62);
    place(torso, new THREE.CylinderGeometry(0.045, 0.045, 0.014, 16), cm, 0, 0.255, 0.215, Math.PI / 2 - 0.3);
  }
  if (acc.has('pearls')) for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; place(torso, new THREE.SphereGeometry(0.022, 8, 6), std({ color: '#f6f2ea', roughness: 0.2 }), Math.cos(a) * 0.165, 0.38 + Math.sin(a) * 0.06 * 0, Math.sin(a) * 0.15 + 0.03); }
  if (acc.has('headphones')) {
    place(torso, new THREE.TorusGeometry(0.17, 0.02, 8, 24, Math.PI), std({ color: '#2a2d33' }), 0, 0.44, 0.02, -0.2, 0, Math.PI);
    for (const s of [-1, 1]) place(torso, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16), std({ color: '#e74c3c', roughness: 0.4 }), s * 0.17, 0.44, 0.02, 0, 0, Math.PI / 2);
  }
  // back items
  if (d.back === 'sack') {
    place(torso, new THREE.SphereGeometry(0.2, 18, 14), std({ map: sackTex(), roughness: 1 }), 0, 0.17, -0.27, 0, Math.PI, 0, 1.05, 1.15, 0.8);
    place(torso, new THREE.ConeGeometry(0.07, 0.14, 10), std({ color: '#b8955f' }), 0, 0.42, -0.3);
    place(torso, new THREE.TorusGeometry(0.045, 0.014, 6, 12), std({ color: '#6a4a2a' }), 0, 0.36, -0.3, Math.PI / 2);
    place(torso, new THREE.TorusGeometry(0.29, 0.016, 6, 30), std({ color: '#6a4a2a' }), 0, 0.17, -0.02, 0.15, Math.PI / 2, 0.75, 1, 1, 0.82);
  }
  if (d.back === 'pack') {
    const pm = std({ map: fabric('#3a4250') });
    place(torso, new RoundedBoxGeometry(0.34, 0.36, 0.16, 3, 0.06), pm, 0, 0.17, -0.25);
    place(torso, new RoundedBoxGeometry(0.26, 0.12, 0.06, 2, 0.03), pm, 0, 0.06, -0.33);
    for (const s of [-1, 1]) place(torso, new RoundedBoxGeometry(0.045, 0.4, 0.03, 2, 0.01), std({ color: '#2a2f38' }), s * 0.12, 0.2, 0.2, -0.12);
  }
  // ---- arms (shoulder pivots inside torso) ----
  const arms = [];
  for (const s of [1, -1]) {
    const arm = new THREE.Group(); arm.position.set(s * 0.205, 0.345, 0); torso.add(arm);
    const r = puffy ? 0.084 : 0.077, len = 0.2;
    place(arm, new THREE.CapsuleGeometry(r, len, 6, 14), sleeveMat, 0, -len / 2, 0);
    const cuffMat = ['shearling', 'furcoat'].includes(t) ? coatFurMat : (t === 'bomber' || t === 'varsity' || t === 'tracksuit') ? std({ map: knitTex(t === 'varsity' ? J.color : J.c2 || J.color) }) : sleeveMat;
    place(arm, new THREE.TorusGeometry(r - 0.012, ['shearling', 'furcoat'].includes(t) ? 0.04 : 0.024, 8, 18), cuffMat, 0, -0.245, 0, Math.PI / 2);
    const mm = s > 0 ? mittMatL : mittMat;
    place(arm, new THREE.SphereGeometry(0.083, 16, 12), mm, 0, -0.32, 0.005, 0, 0, 0, 0.92, 1.18, 0.82);
    place(arm, new THREE.SphereGeometry(0.036, 10, 8), mm, -s * 0.055, -0.295, 0.045, 0, 0, 0, 1, 1.3, 1);
    const hand = new THREE.Group(); hand.position.set(0, -0.33, 0.02); arm.add(hand);
    arm.userData.hand = hand;
    arms.push(arm);
  }
  // ---- head ----
  const neck = new THREE.Group(); neck.position.set(0, 0.45, 0); torso.add(neck);
  const head = new THREE.Group(); head.position.set(0, 0.235, 0.01); neck.add(head);
  head.scale.set(1 / bw * 1.0, 1 / bh, 1 / Math.min(1.12, 0.92 + bw * 0.1));
  const headInner = new THREE.Group(); headInner.scale.set(1.03 * 1.07, 0.97 * 1.07, 0.98 * 1.07); headInner.position.y = 0.02; head.add(headInner);
  const faceCanvas = document.createElement('canvas');
  const fdef = Object.assign({ skin: d.skin, hairColor: d.hair.color }, d.face);
  const faceKey = d.id;
  if (!FACE_CACHE.has(faceKey)) FACE_CACHE.set(faceKey, {});
  const faces = FACE_CACHE.get(faceKey);
  const getFace = (e) => faces[e] || (faces[e] = paintFace(document.createElement('canvas'), fdef, e));
  const faceTex = new THREE.CanvasTexture(getFace('normal')); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 4;
  const faceMat = std({ map: faceTex, roughness: 0.6 });
  const front = new THREE.SphereGeometry(HEAD_R, 40, 28, 0, Math.PI);
  const uv = front.attributes.uv, p = front.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * HEAD_R), 0.5 + p.getY(i) / (2 * HEAD_R));
  const fm = place(headInner, front, faceMat); fm.userData.keep = true; fm.castShadow = true;
  place(headInner, new THREE.SphereGeometry(HEAD_R, 40, 28, Math.PI, Math.PI), skinMat);
  // ears & nose
  for (const s of [-1, 1]) place(headInner, new THREE.SphereGeometry(0.066, 12, 10), skinMat, s * 0.292, -0.02, -0.01, 0, 0, 0, 0.55, 1, 0.82);
  const nz = 0.276, ny = -0.1;
  const nose = d.nose || 'button';
  const noseMat = nose === 'red' ? std({ color: shadeHex(d.skin, [1.05, 0.82, 0.8]), roughness: 0.5 }) : skinMat;
  if (nose === 'button') place(headInner, new THREE.SphereGeometry(0.04, 14, 10), noseMat, 0, ny, nz + 0.004);
  else if (nose === 'round' || nose === 'red') place(headInner, new THREE.SphereGeometry(0.054, 14, 10), noseMat, 0, ny, nz - 0.006, 0, 0, 0, 1.1, 0.95, 1);
  else if (nose === 'long') place(headInner, new THREE.CapsuleGeometry(0.04, 0.07, 6, 10), noseMat, 0, ny - 0.005, nz + 0.02, Math.PI / 2 - 0.35);

  // hair & hats
  buildHairAndHat(d, headInner, { std, hairMat, skinMat, coatFurMat });
  // face accessories
  if (acc.has('shades') || acc.has('heartShades') || acc.has('shadesUp')) {
    const up = acc.has('shadesUp');
    const sm = acc.has('heartShades') ? std({ color: '#e0245e', roughness: 0.15, metalness: 0.3 }) : darkGloss;
    const y = up ? 0.17 : -0.04, z = up ? 0.255 : 0.286, rx = up ? -0.5 : 0;
    for (const s of [-1, 1]) place(headInner, new RoundedBoxGeometry(0.13, 0.095, 0.025, 2, 0.022), sm, s * 0.092, y, z - 0.012, rx, s * 0.3);
    place(headInner, new THREE.BoxGeometry(0.05, 0.012, 0.015), sm, 0, y + 0.02, z + 0.004, rx);
    for (const s of [-1, 1]) place(headInner, new THREE.BoxGeometry(0.012, 0.012, 0.26), sm, s * 0.2, y + 0.01, z - 0.14, rx, s * 0.55);
  }
  if (acc.has('glasses') || acc.has('monocle')) {
    const gm = std({ color: '#3a2a20', roughness: 0.4 });
    const sides = acc.has('monocle') ? [-1] : [-1, 1];
    for (const s of sides) {
      place(headInner, new THREE.TorusGeometry(0.066, 0.01, 8, 24), acc.has('monocle') ? goldMat : gm, s * 0.092, -0.042, 0.283, 0, s * 0.31);
      place(headInner, new THREE.CircleGeometry(0.064, 20), std({ color: '#cfe6ff', transparent: true, opacity: 0.22, roughness: 0.05 }), s * 0.092, -0.042, 0.281, 0, s * 0.31);
    }
    if (!acc.has('monocle')) { place(headInner, new THREE.BoxGeometry(0.04, 0.01, 0.01), gm, 0, -0.03, 0.296); for (const s of [-1, 1]) place(headInner, new THREE.BoxGeometry(0.008, 0.008, 0.24), gm, s * 0.2, -0.01, 0.16, 0, s * 0.62); }
    else place(headInner, new THREE.TorusGeometry(0.12, 0.004, 4, 20, 2.2), goldMat, -0.12, -0.15, 0.24, 0, 0.6, 1.2);
  }
  if (acc.has('earring') || acc.has('earrings') || acc.has('hoops')) {
    const big = acc.has('hoops');
    const sides = acc.has('earring') ? [1] : [-1, 1];
    for (const s of sides) place(headInner, new THREE.TorusGeometry(big ? 0.045 : 0.022, big ? 0.008 : 0.006, 6, 18), goldMat, s * 0.3, big ? -0.1 : -0.075, 0.0, 0, Math.PI / 2);
  }
  if (acc.has('toothpick')) place(headInner, new THREE.CylinderGeometry(0.006, 0.006, 0.13, 5), std({ color: '#e2c28a' }), 0.08, -0.16, 0.26, Math.PI / 2 - 0.2, 0, -0.5);

  // frozen ice block (hidden)
  const ice = new THREE.Mesh(new RoundedBoxGeometry(0.95, 1.75, 0.85, 3, 0.14), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.1, emissive: 0x3a7ab0, emissiveIntensity: 0.25 }));
  ice.position.y = 0.82; ice.visible = false; root.add(ice);

  // merge static meshes per pivot for fewer draw calls
  for (const grp of [torso, headInner, neck, ...arms, ...legs]) mergeChildren(grp);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  ice.castShadow = false;

  const rig = {
    def: d, root, body, torso, neck, head, legL: legs[0], legR: legs[1], armL: arms[0], armR: arms[1],
    handR: arms[1].userData.hand, handL: arms[0].userData.hand, ice, faceTex, mats,
    phase: Math.random() * 10, walk: 0, blinkT: 1 + Math.random() * 3, expr: 'normal', seed: Math.random() * 100, t: 0,
    setExpression(e) { if (e === this.expr) return; this.expr = e; faceTex.image = getFace(e); faceTex.needsUpdate = true; },
    update(dt, st) { animate(this, dt, st); },
    dispose() { root.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); for (const m of mats) m.dispose(); faceTex.dispose(); },
    held: null,
  };
  return rig;
}
function shadeHex(h, f) { const [r, g, b] = hexToRgb(h); return new THREE.Color(`rgb(${Math.min(255, r * f[0]) | 0},${Math.min(255, g * f[1]) | 0},${Math.min(255, b * f[2]) | 0})`); }

// ---------- hair & hats ----------
const COVERS = new Set(['beanie', 'watchcap', 'ushanka', 'trapper', 'aviator', 'hood', 'balaclava', 'babushka', 'souwester', 'bandana', 'capback', 'cap', 'fedora', 'bucket', 'flatcap']);
function buildHairAndHat(d, H, { std, hairMat, skinMat, coatFurMat }) {
  const R = 0.3;
  const hat = d.hat || { type: 'none' };
  const hs = d.hair.style;
  const covered = COVERS.has(hat.type);
  const sph = (r, ws, hs2, phiS, phiL, thS, thL) => new THREE.SphereGeometry(r, ws, hs2, phiS, phiL, thS, thL);
  const cap = (r = 0.312, tilt = -0.32, th = 0.56) => place(H, sph(r, 32, 16, 0, Math.PI * 2, 0, Math.PI * th), hairMat, 0, 0.0, -0.005, tilt);
  const tuft = (x, y, z, s = 1) => place(H, new THREE.SphereGeometry(0.058 * s, 10, 8), hairMat, x, y, z, 0, 0, 0, 1.25, 0.75, 0.7);
  const fringe = () => { tuft(-0.1, 0.125, 0.255); tuft(0.0, 0.14, 0.265, 1.1); tuft(0.1, 0.12, 0.255); tuft(-0.26, 0.05, 0.1, 0.9); tuft(0.26, 0.05, 0.1, 0.9); };
  // ---- hair ----
  const want = (hs === 'tufts' && !covered) ? 'cap' : hs;
  if (covered || d.hairCap === false) {
    if (['tufts', 'cap', 'messy', 'bowl', 'buzz', 'curly', 'slick'].includes(hs) && !['balaclava', 'hood', 'babushka'].includes(hat.type)) { if (['fedora', 'bucket', 'flatcap'].includes(hat.type)) cap(0.31, -0.5, 0.56); else fringe(); }
  } else {
    if (['cap', 'messy', 'ponytail', 'pigtails', 'bun', 'afropuffs', 'curly', 'braids', 'slick'].includes(want) || d.hairCap) cap(0.312, want === 'slick' ? -0.42 : -0.32);
    if (want === 'cap' || want === 'curly' || want === 'messy') fringe();
    if (want === 'buzz') place(H, sph(0.306, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), std({ color: d.hair.color, roughness: 0.95, transparent: true, opacity: 0.85 }), 0, 0, -0.005, -0.35);
    if (want === 'bowl') { place(H, sph(0.322, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.47), hairMat, 0, 0, 0, -0.1); place(H, new THREE.TorusGeometry(0.29, 0.035, 8, 30), hairMat, 0, 0.065, -0.03, Math.PI / 2 - 0.1); }
    if (want === 'slick') place(H, new THREE.SphereGeometry(0.1, 14, 10), hairMat, 0.03, 0.22, 0.15, 0, 0, 0.3, 1.3, 0.8, 1);
    if (want === 'messy') for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const r = 0.2; place(H, new THREE.ConeGeometry(0.05, 0.15, 8), hairMat, Math.cos(a) * r * 0.9, 0.24 + Math.sin(i * 3.1) * 0.02, Math.sin(a) * r * 0.8 - 0.03, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); }
    if (want === 'mohawk') for (let i = 0; i < 6; i++) { const a = -0.9 + i * 0.36; place(H, new THREE.ConeGeometry(0.055, 0.2, 10), hairMat, 0, Math.cos(a) * 0.31, Math.sin(a) * 0.31, a, 0, 0, 0.5, 1, 1.6); }
    if (want === 'ponytail') { place(H, new THREE.CapsuleGeometry(0.065, 0.24, 6, 10), hairMat, 0, -0.06, -0.36, 0.55); place(H, new THREE.TorusGeometry(0.05, 0.018, 6, 12), std({ color: '#d23a2f' }), 0, 0.06, -0.3, 0.55 + Math.PI / 2); }
    if (want === 'pigtails') for (const s of [-1, 1]) { place(H, new THREE.CapsuleGeometry(0.06, 0.16, 6, 10), hairMat, s * 0.36, -0.06, -0.06, 0, 0, s * 0.75); place(H, new THREE.SphereGeometry(0.035, 8, 6), std({ color: '#f2d04a' }), s * 0.29, 0.0, -0.06); }
    if (want === 'bun') place(H, new THREE.SphereGeometry(0.11, 14, 10), hairMat, 0, 0.2, -0.24);
    if (want === 'afropuffs') for (const s of [-1, 1]) place(H, new THREE.SphereGeometry(0.135, 14, 10), hairMat, s * 0.2, 0.24, -0.06);
    if (want === 'curly') for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 1.6 + Math.PI * 0.7; place(H, new THREE.SphereGeometry(0.075, 10, 8), hairMat, Math.cos(a) * 0.29, 0.02 + (i % 3) * 0.06, Math.sin(a) * 0.29 - 0.02); }
    if (want === 'afro') {
      place(H, new THREE.SphereGeometry(0.375, 22, 16), hairMat, 0, 0.13, -0.11);
      for (let i = 0; i < 18; i++) { const a = i * 2.39996, y = 1 - (i / 17) * 1.4; const r = Math.sqrt(Math.max(0, 1 - y * y)); place(H, new THREE.SphereGeometry(0.12, 10, 8), hairMat, Math.cos(a) * r * 0.36, 0.13 + y * 0.33, -0.11 + Math.sin(a) * r * 0.33 - 0.02); }
    }
    if (want === 'bob') {
      const g = cutGeo(sph(0.335, 72, 44, 0, Math.PI * 2, 0, Math.PI * 0.68), (x, y, z) => z > 0.12 && y < 0.07);
      g.computeVertexNormals(); place(H, g, hairMat, 0, 0, -0.01);
    }
    if (want === 'braids') for (const s of [-1, 1]) for (let i = 0; i < 6; i++) place(H, new THREE.SphereGeometry(0.048, 10, 8), hairMat, s * (0.25 - i * 0.004), -0.12 - i * 0.075, -0.04 + i * 0.012);
    if (want === 'sidetufts') { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) place(H, new THREE.SphereGeometry(0.07, 10, 8), hairMat, s * 0.28, 0.06 - i * 0.04, -0.05 - i * 0.06); for (let i = 0; i < 4; i++) place(H, new THREE.SphereGeometry(0.075, 10, 8), hairMat, -0.15 + i * 0.1, -0.02, -0.27); }
  }
  // ---- hats ----
  const hc = hat.color;
  const typ = hat.type;
  if (typ === 'beanie' || typ === 'watchcap') {
    const m = std({ map: knitTex(hc, hat.c2, hat.stripes), roughness: 0.95 });
    const short = typ === 'watchcap';
    place(H, sph(0.322, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), m, 0, short ? 0.06 : 0.035, -0.005, -0.28, 0, 0, 1, short ? 1.0 : 1.2, 1);
    place(H, new THREE.TorusGeometry(0.312, short ? 0.07 : 0.058, 12, 36), std({ map: knitTex(hat.stripes ? hc : shade2(hc, 0.9)), roughness: 0.95 }), 0, short ? 0.07 : 0.045, -0.005, Math.PI / 2 - 0.28, 0, 0, 1, 1, short ? 1.5 : 1.25);
    if (hat.pom) place(H, new THREE.SphereGeometry(hat.bigPom ? 0.13 : 0.085, 14, 10), std({ map: furTex(hat.pom), roughness: 1 }), 0, short ? 0.38 : 0.43, -0.1);
  } else if (typ === 'ushanka' || typ === 'trapper' || typ === 'aviator') {
    const crown = typ === 'trapper' ? std({ map: plaidTex(hc, hat.c2) }) : std({ map: typ === 'aviator' ? fabric(hc) : furTex(hc), roughness: typ === 'aviator' ? 0.5 : 1 });
    const fur = std({ map: furTex(hat.fur || '#efe6d8'), roughness: 1 });
    place(H, sph(0.33, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), crown, 0, 0.06, -0.01, -0.12, 0, 0, 1.03, 1.08, 1.03);
    place(H, new THREE.TorusGeometry(0.33, 0.075, 12, 36), fur, 0, 0.07, -0.01, Math.PI / 2 - 0.12);
    if (typ !== 'aviator') place(H, new RoundedBoxGeometry(0.42, 0.16, 0.09, 3, 0.04), fur, 0, 0.2, 0.3, -0.45);
    for (const s of [-1, 1]) {
      place(H, new RoundedBoxGeometry(0.1, 0.3, 0.22, 3, 0.05), typ === 'aviator' ? crown : fur, s * 0.325, -0.07, -0.02, 0, 0, s * 0.08);
      if (typ === 'aviator') place(H, new THREE.TorusGeometry(0.06, 0.02, 6, 14), fur, s * 0.33, -0.21, -0.02, Math.PI / 2);
    }
    if (typ === 'aviator') for (const s of [-1, 1]) { place(H, new THREE.CylinderGeometry(0.065, 0.065, 0.05, 18), std({ color: '#4a3a2a', roughness: 0.4 }), s * 0.085, 0.24, 0.24, Math.PI / 2 - 0.65); place(H, new THREE.CircleGeometry(0.052, 18), std({ color: '#8fd0ff', roughness: 0.05, metalness: 0.4 }), s * 0.085, 0.256, 0.262, -0.65); }
  } else if (typ === 'cap' || typ === 'capback') {
    const m = std({ map: fabric(hc), roughness: 0.8 });
    place(H, sph(0.318, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), m, 0, 0.04, 0, -0.18, 0, 0, 1, 0.9, 1);
    const back = typ === 'capback';
    place(H, new THREE.CylinderGeometry(0.22, 0.22, 0.022, 24, 1, false, -Math.PI / 2, Math.PI), std({ color: hat.c2 || hc }), 0, 0.08, back ? -0.27 : 0.27, back ? -0.18 : -0.18, back ? Math.PI : 0, 0, 1, 1, 0.9);
    place(H, new THREE.SphereGeometry(0.03, 8, 6), std({ color: hat.c2 || hc }), 0, 0.33, 0.0);
    if (back) { tuft(-0.08, 0.14, 0.27); tuft(0.05, 0.15, 0.27, 1.1); }
  } else if (typ === 'flatcap') {
    const m = std({ map: plaidTex(hc, hat.c2 || shade2(hc, 0.7)) });
    place(H, sph(0.33, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), m, 0, 0.09, 0.02, 0.16, 0, 0, 1.08, 0.78, 1.12);
    place(H, new THREE.CylinderGeometry(0.19, 0.19, 0.022, 20, 1, false, 0, Math.PI), m, 0, 0.11, 0.3, 0.22, -Math.PI / 2, 0, 1, 1, 0.75);
  } else if (typ === 'hood' || typ === 'balaclava') {
    const bal = typ === 'balaclava';
    const r = bal ? 0.31 : 0.355;
    const m = std({ map: bal ? knitTex(hc) : fabric(hc), roughness: 0.9 });
    const g = cutGeo(sph(r, 72, 54), bal ? (x, y, z) => z > 0.1 && Math.pow(x / 0.17, 2) + Math.pow((y + 0.05) / 0.16, 2) < 1 : (x, y, z) => z > 0.05 && Math.pow(x / 0.25, 2) + Math.pow((y + 0.04) / 0.26, 2) < 1);
    g.computeVertexNormals();
    place(H, g, m, 0, bal ? 0 : 0.02, bal ? 0 : -0.03);
    if (bal) {
      place(H, new THREE.TorusGeometry(0.17, 0.026, 8, 28), std({ map: knitTex(shade2(hc, 1.3)) }), 0, -0.05, 0.262, 0, 0, 0, 1, 0.96, 1);
    } else {
      place(H, new THREE.TorusGeometry(0.255, 0.07, 12, 32), std({ map: furTex(hat.fur || '#e8e4dc'), roughness: 1 }), 0, -0.02, 0.21, -0.05, 0, 0, 1, 1.05, 1);
    }
  } else if (typ === 'beret') {
    place(H, new THREE.SphereGeometry(0.29, 24, 12), std({ map: fabric(hc), roughness: 0.9 }), 0.04, 0.24, -0.02, 0, 0, 0.22, 1.18, 0.32, 1.15);
    place(H, new THREE.CylinderGeometry(0.012, 0.02, 0.05, 6), std({ color: hc }), 0.08, 0.34, -0.02, 0, 0, 0.22);
  } else if (typ === 'fedora') {
    const m = std({ map: fabric(hc), roughness: 0.7 });
    const grp = new THREE.Group(); grp.position.set(0, 0.1, 0.0); grp.rotation.set(0.1, 0, -0.08); H.add(grp);
    place(grp, new THREE.CylinderGeometry(0.25, 0.295, 0.27, 28), m, 0, 0.14, 0);
    place(grp, new THREE.CylinderGeometry(0.298, 0.3, 0.06, 28), std({ color: hat.c2 || '#111' }), 0, 0.04, 0);
    place(grp, new THREE.CylinderGeometry(0.47, 0.47, 0.022, 32), m, 0, 0.0, 0, 0, 0, 0, 1, 1, 0.95);
    place(grp, new THREE.SphereGeometry(0.21, 16, 8), std({ color: shade2(hc, 0.8) }), 0, 0.27, 0, 0, 0, 0, 1, 0.22, 0.8);
    mergeChildren(grp);
  } else if (typ === 'bucket') {
    const m = std({ map: fabric(hc), roughness: 0.85 });
    place(H, new THREE.CylinderGeometry(0.255, 0.305, 0.24, 28), m, 0, 0.19, -0.01, -0.06);
    place(H, new THREE.CylinderGeometry(0.255, 0.255, 0.02, 28), m, 0, 0.31, -0.02, -0.06);
    place(H, new THREE.CylinderGeometry(0.305, 0.45, 0.1, 28, 1, true), std({ map: fabric(hc), roughness: 0.85, side: THREE.DoubleSide }), 0, 0.04, -0.01, -0.06);
  } else if (typ === 'earmuffs') {
    place(H, new THREE.TorusGeometry(0.315, 0.022, 8, 24, Math.PI), std({ color: hat.c2 || '#ddd', roughness: 0.4 }), 0, 0.0, 0.0, 0, 0, 0);
    for (const s of [-1, 1]) place(H, new THREE.SphereGeometry(0.105, 16, 12), std({ map: furTex(hc), roughness: 1 }), s * 0.31, -0.02, 0, 0, 0, 0, 0.75, 1, 1);
  } else if (typ === 'babushka') {
    const m = std({ map: dotsTex(hc, hat.c2 || '#f2c94c'), roughness: 0.9 });
    const g = cutGeo(sph(0.33, 72, 48, 0, Math.PI * 2, 0, Math.PI * 0.8), (x, y, z) => z > 0.02 && Math.pow(x / 0.24, 2) + Math.pow((y + 0.06) / 0.26, 2) < 1);
    g.computeVertexNormals(); place(H, g, m, 0, 0.0, -0.01);
    place(H, new THREE.TorusGeometry(0.235, 0.03, 8, 36), m, 0, -0.06, 0.205, -0.08, 0, 0, 1, 1.08, 1);
    place(H, new THREE.SphereGeometry(0.06, 10, 8), m, 0.0, -0.3, 0.14);
    place(H, new THREE.ConeGeometry(0.05, 0.14, 6), m, 0.05, -0.36, 0.13, 0.3, 0, 0.6);
  } else if (typ === 'souwester') {
    const m = std({ color: hc, roughness: 0.35 });
    place(H, sph(0.33, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), m, 0, 0.07, -0.01, -0.12, 0, 0, 1, 0.95, 1);
    place(H, new THREE.CylinderGeometry(0.33, 0.5, 0.12, 30, 1, true), std({ color: hc, roughness: 0.35, side: THREE.DoubleSide }), 0, 0.03, -0.04, -0.18);
  } else if (typ === 'pillbox') {
    place(H, new THREE.CylinderGeometry(0.13, 0.13, 0.13, 24), std({ color: hc, roughness: 0.6 }), 0.09, 0.3, 0.02, 0, 0, -0.25);
    place(H, new THREE.CylinderGeometry(0.133, 0.133, 0.03, 24), std({ color: hat.c2, roughness: 0.3, metalness: 0.6 }), 0.087, 0.255, 0.02, 0, 0, -0.25);
  } else if (typ === 'goggles' || typ === 'headband' || typ === 'bandana') {
    const m = typ === 'bandana' ? std({ map: hat.dots ? dotsTex(hc, '#ffffff') : fabric(hc) }) : std({ color: hc, roughness: typ === 'goggles' ? 0.5 : 0.85 });
    if (typ === 'bandana') { const g = sph(0.318, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.42); place(H, g, m, 0, 0.03, -0.01, -0.3); }
    place(H, new THREE.TorusGeometry(0.31, typ === 'headband' ? 0.035 : 0.028, 8, 32), m, 0, 0.13, -0.01, Math.PI / 2 - 0.3, 0, 0, 1, 1, typ === 'headband' ? 1.8 : 1.4);
    if (typ !== 'goggles') for (const s of [-1, 1]) place(H, new RoundedBoxGeometry(0.06, 0.16, 0.02, 2, 0.01), m, s * 0.04, 0.0, -0.33, 0.3, 0, s * 0.35);
    if (typ === 'goggles') for (const s of [-1, 1]) {
      place(H, new THREE.CylinderGeometry(0.068, 0.068, 0.06, 18), std({ color: '#3a3f47', roughness: 0.35, metalness: 0.5 }), s * 0.085, 0.2, 0.245, Math.PI / 2 - 0.55);
      place(H, new THREE.CircleGeometry(0.055, 18), std({ color: '#ffb347', roughness: 0.05, metalness: 0.4, emissive: '#5a3000' }), s * 0.085, 0.218, 0.272, -0.55);
    }
  }
}
function shade2(h, f) { const [r, g, b] = hexToRgb(h); const c = (v) => Math.min(255, v * f) | 0; return '#' + ((1 << 24) | (c(r) << 16) | (c(g) << 8) | c(b)).toString(16).slice(1); }

// ---------- procedural animation ----------
// st: { speed, grounded, action: 'idle'|'dig'|'warm'|'cold'|'frozen'|'cheer'|'wave'|'eat'|'search'|'toasted'|'carry', cold: 0..1, time }
export function animate(rig, dt, st) {
  rig.t += dt;
  const t = rig.t;
  const sp = st.speed || 0;
  rig.walk += ((Math.min(1, sp / 3)) - rig.walk) * Math.min(1, dt * 8);
  const w = rig.walk;
  rig.phase += sp * dt * 2.7;
  const ph = rig.phase;
  const frozen = st.action === 'frozen';
  rig.ice.visible = frozen;
  if (frozen) { rig.setExpression('cold'); return; }
  const air = st.grounded === false;
  // defaults
  let lL = Math.sin(ph) * 0.8 * w, lR = -Math.sin(ph) * 0.8 * w;
  let aLx = -Math.sin(ph) * 0.65 * w, aRx = Math.sin(ph) * 0.65 * w;
  let aLz = 0.16 + Math.sin(t * 2.1 + rig.seed) * 0.03, aRz = -0.16 - Math.sin(t * 2.1 + rig.seed) * 0.03;
  let lean = 0.06 * w, bodyY = Math.abs(Math.sin(ph)) * 0.045 * w, bodyX = 0, twist = Math.sin(ph) * 0.1 * w;
  let headX = 0, headY = Math.sin(t * 0.45 + rig.seed) * 0.3 * (1 - w), headZ = 0;
  if (air) { lL = -0.5; lR = 0.3; aLz = 0.6; aRz = -0.6; aLx = -0.4; aRx = -0.4; }
  const cold = st.cold || 0;
  const a = st.action;
  if (a === 'dig') {
    const c = Math.sin(t * 9);
    aLx = -1.0 + c * 0.45; aRx = -0.75 + c * 0.45; aLz = -0.28; aRz = 0.4; lean = 0.25 + c * 0.1; headX = 0.2;
  } else if (a === 'warm') {
    aLx = -1.35 + Math.sin(t * 7) * 0.06; aRx = -1.35 - Math.sin(t * 7) * 0.06; aLz = -0.12; aRz = 0.12; lean = 0.05; headX = 0.1;
  } else if (a === 'cheer') {
    aLx = -2.9 + Math.sin(t * 10) * 0.2; aRx = -2.9 - Math.sin(t * 10) * 0.2; aLz = 0.3; aRz = -0.3; bodyY = Math.abs(Math.sin(t * 6)) * 0.18; headX = -0.25;
  } else if (a === 'wave') {
    aRx = -2.6; aRz = -0.4 + Math.sin(t * 10) * 0.35;
  } else if (a === 'eat') {
    aRx = -2.1 + Math.sin(t * 14) * 0.08; aRz = 0.55; headX = -0.08;
  } else if (a === 'search') {
    aLx = -1.1 + Math.sin(t * 13) * 0.3; aRx = -1.1 - Math.sin(t * 13) * 0.3; aLz = -0.2; aRz = 0.2; lean = 0.3; headX = 0.25;
  } else if (a === 'toasted') {
    bodyY = Math.abs(Math.sin(t * 13)) * 0.28; aLx = -2.5 + Math.sin(t * 20) * 0.8; aRx = -2.5 - Math.sin(t * 20) * 0.8; aLz = 0.5; aRz = -0.5; headZ = Math.sin(t * 18) * 0.2;
  } else if (a === 'carry') {
    aRx = -0.9; aRz = 0.05;
  } else if (cold > 0.35 && w < 0.5) { // hug yourself & shiver (like freezing in the wind)
    const c = Math.min(1, (cold - 0.35) * 2.2);
    aLx = aLx * (1 - c) + -1.1 * c; aRx = aRx * (1 - c) + -1.1 * c; aLz = aLz * (1 - c) + -0.95 * c; aRz = aRz * (1 - c) + 0.95 * c;
    bodyX = Math.sin(t * 70) * 0.006 * c; headZ = Math.sin(t * 55) * 0.03 * c; headX = 0.12 * c;
  }
  if (st.holding && !['dig', 'cheer', 'wave', 'toasted', 'warm'].includes(a)) { aRx = Math.min(aRx, -0.55); aRz = 0.12; }
  const k = Math.min(1, dt * 14);
  const L = (o, prop, v) => { o.rotation[prop] += (v - o.rotation[prop]) * k; };
  L(rig.legL, 'x', lL); L(rig.legR, 'x', lR);
  L(rig.armL, 'x', aLx); L(rig.armR, 'x', aRx); L(rig.armL, 'z', aLz); L(rig.armR, 'z', aRz);
  L(rig.torso, 'x', lean); L(rig.torso, 'y', twist);
  rig.torso.scale.y = 1 + Math.sin(t * 2.2 + rig.seed) * 0.012;
  rig.body.position.y += (bodyY - rig.body.position.y) * k;
  rig.body.position.x = bodyX;
  L(rig.neck, 'x', headX); L(rig.neck, 'y', headY); L(rig.neck, 'z', headZ);
  // face
  rig.blinkT -= dt;
  let expr = a === 'cheer' ? 'happy' : a === 'toasted' ? 'hurt' : cold > 0.55 ? 'cold' : st.expr || 'normal';
  if (rig.blinkT < 0) { if (rig.blinkT < -0.12) rig.blinkT = 2 + Math.random() * 4; else if (expr === 'normal') expr = 'blink'; }
  rig.setExpression(expr);
}
