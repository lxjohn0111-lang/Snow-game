// Procedural canvas textures (wood, roof, floor, signs) – no external assets needed
import * as THREE from 'three';
import { mulberry32 } from '../util.js';

const cache = {};
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Greyscale-ish plank texture (tinted by vertex colour). 1 texture unit = 2m.
export function planksTex() {
  if (cache.planks) return cache.planks;
  const W = 512, H = 512, c = canvas(W, H), g = c.getContext('2d');
  const rnd = mulberry32(7);
  const rows = 8; // 8 planks per 2m => 25cm boards
  const ph = H / rows;
  for (let r = 0; r < rows; r++) {
    let x = 0;
    while (x < W) {
      const len = 140 + rnd() * 260;
      const v = 200 + rnd() * 45;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, r * ph, len, ph);
      // grain
      for (let s = 0; s < 9; s++) {
        const y = r * ph + 3 + rnd() * (ph - 6);
        g.strokeStyle = `rgba(60,40,30,${0.05 + rnd() * 0.08})`;
        g.lineWidth = 1 + rnd() * 1.5;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 6; k++) g.lineTo(x + (k + 1) * len / 6, y + (rnd() - 0.5) * 4);
        g.stroke();
      }
      if (rnd() < 0.3) { // knot
        const kx = x + rnd() * len, ky = r * ph + ph * (0.3 + rnd() * 0.4);
        g.fillStyle = 'rgba(70,45,30,0.35)'; g.beginPath(); g.ellipse(kx, ky, 6 + rnd() * 5, 3 + rnd() * 2, 0, 0, Math.PI * 2); g.fill();
      }
      // end gap
      g.fillStyle = 'rgba(30,18,10,0.7)'; g.fillRect(x + len - 2, r * ph, 3, ph);
      x += len;
    }
    // plank shadow gaps + top highlight (gives chunky board depth)
    g.fillStyle = 'rgba(25,15,8,0.85)'; g.fillRect(0, r * ph + ph - 4, W, 4);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, r * ph, W, 3);
    const grd = g.createLinearGradient(0, r * ph, 0, r * ph + ph);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = grd; g.fillRect(0, r * ph, W, ph);
  }
  return (cache.planks = toTex(c));
}

export function shinglesTex() {
  if (cache.shingles) return cache.shingles;
  const W = 256, H = 256, c = canvas(W, H), g = c.getContext('2d');
  const rnd = mulberry32(11);
  g.fillStyle = '#bbb'; g.fillRect(0, 0, W, H);
  const rows = 8, rh = H / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 16;
    for (let x = -32 + off; x < W; x += 32) {
      const v = 170 + rnd() * 70;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x + 1, r * rh, 30, rh - 1);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, r * rh, 2, rh);
    }
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, r * rh + rh - 3, W, 3);
  }
  return (cache.shingles = toTex(c));
}

export function stoneTex() {
  if (cache.stone) return cache.stone;
  const W = 256, H = 256, c = canvas(W, H), g = c.getContext('2d');
  const rnd = mulberry32(5);
  g.fillStyle = '#777'; g.fillRect(0, 0, W, H);
  for (let r = 0; r < 6; r++) {
    let x = -rnd() * 40;
    while (x < W) {
      const w = 36 + rnd() * 40, v = 150 + rnd() * 80;
      g.fillStyle = `rgb(${v},${v},${v + 8})`;
      g.beginPath();
      g.roundRect(x + 2, r * 43 + 2, w - 4, 39, 10);
      g.fill();
      x += w;
    }
  }
  return (cache.stone = toTex(c));
}

// Subtle fabric/noise texture for clothing
export function fabricTex() {
  if (cache.fabric) return cache.fabric;
  const W = 128, c = canvas(W, W), g = c.getContext('2d');
  const id = g.createImageData(W, W);
  const rnd = mulberry32(3);
  for (let i = 0; i < W * W; i++) {
    const x = i % W, y = (i / W) | 0;
    const weave = ((x + y) % 4 < 2 ? 6 : -6) + ((x - y + 400) % 4 < 2 ? 4 : -4);
    const v = 235 + weave + rnd() * 14;
    id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  return (cache.fabric = toTex(c));
}

// Sign board with text (shops)
export function signTex(text, opts = {}) {
  const W = 1024, H = 256, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = opts.bg || '#5b3a24'; g.fillRect(0, 0, W, H);
  // planks
  for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(0,0,0,${0.08 + (i % 2) * 0.06})`; g.fillRect(0, i * 64, W, 64); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, i * 64 + 61, W, 3); }
  g.strokeStyle = opts.border || '#2e1c10'; g.lineWidth = 18; g.strokeRect(9, 9, W - 18, H - 18);
  g.font = `${opts.size || 120}px "Lilita One", "Arial Black", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 14; g.strokeStyle = 'rgba(30,18,8,0.9)'; g.strokeText(text, W / 2, H / 2 + 8);
  g.fillStyle = opts.fg || '#ffe9b8'; g.fillText(text, W / 2, H / 2 + 8);
  return toTex(c, false);
}

// Paper note texture
export function noteTex(lines) {
  const W = 256, H = 320, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#f4ecd2'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(80,120,200,0.35)'; g.lineWidth = 2;
  for (let y = 60; y < H; y += 28) { g.beginPath(); g.moveTo(10, y); g.lineTo(W - 10, y); g.stroke(); }
  g.fillStyle = '#334'; g.font = '22px "Lilita One", sans-serif';
  lines.forEach((l, i) => g.fillText(l, 18, 52 + i * 28));
  return toTex(c, false);
}

export function stripeTex(c1, c2, n = 6, vertical = true) {
  const key = 'stripe' + c1 + c2 + n + vertical;
  if (cache[key]) return cache[key];
  const W = 128, c = canvas(W, W), g = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? c2 : c1;
    if (vertical) g.fillRect(i * W / n, 0, W / n + 1, W); else g.fillRect(0, i * W / n, W, W / n + 1);
  }
  return (cache[key] = toTex(c));
}

// soft round sprite for particles
export function dotTex() {
  if (cache.dot) return cache.dot;
  const c = canvas(64, 64), g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return (cache.dot = toTex(c, false, false));
}
export function flameTex() {
  if (cache.flame) return cache.flame;
  const c = canvas(64, 128), g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 92, 2, 32, 80, 60);
  grd.addColorStop(0, 'rgba(255,255,220,1)'); grd.addColorStop(0.25, 'rgba(255,210,80,0.95)'); grd.addColorStop(0.6, 'rgba(255,110,20,0.6)'); grd.addColorStop(1, 'rgba(255,60,0,0)');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(58, 50, 62, 90, 32, 126); g.bezierCurveTo(2, 90, 6, 50, 32, 2); g.fill();
  return (cache.flame = toTex(c, false, false));
}
