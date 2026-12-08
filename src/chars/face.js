// Paints expressive cartoon faces onto a canvas that is planar-projected onto the front of the head.
// Canvas 512x512: centre = centre of the head sphere, 256px = head radius.

const S = 512, C = 256;

function ell(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2); }
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f) | 0, gg = Math.min(255, ((n >> 8) & 255) * f) | 0, b = Math.min(255, (n & 255) * f) | 0;
  return `rgb(${r},${gg},${b})`;
}
const OUT = '#2a1a14';

// expression: 'normal' | 'blink' | 'cold' | 'happy' | 'hurt'
export function paintFace(canvas, f, expression = 'normal') {
  canvas.width = S; canvas.height = S;
  const g = canvas.getContext('2d');
  const skin = f.skin;
  g.fillStyle = skin; g.fillRect(0, 0, S, S);
  // soft shading: lighter centre
  const sh = g.createRadialGradient(C, C - 30, 40, C, C, 300);
  sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(1, 'rgba(0,0,0,0.0)');
  g.fillStyle = sh; g.fillRect(0, 0, S, S);

  const eyeY = C + 34 + (f.eyeY || 0), eyeDX = 78 + (f.eyeGap || 0);
  const mouthY = C + 150 + (f.mouthY || 0);

  // under-layers: stubble, beard shadow, wrinkles, freckles, blush
  if (f.stubble) {
    g.fillStyle = shadeHex(skin, 0.78);
    g.globalAlpha = 0.35;
    g.beginPath(); g.moveTo(C - 170, C + 40); g.quadraticCurveTo(C - 140, C + 250, C, C + 240); g.quadraticCurveTo(C + 140, C + 250, C + 170, C + 40);
    g.quadraticCurveTo(C + 90, C + 80, C, C + 70); g.quadraticCurveTo(C - 90, C + 80, C - 170, C + 40); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = shadeHex(skin, 0.55);
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI, r = 80 + Math.random() * 150;
      const x = C + Math.cos(a) * r * 1.05, y = C + 70 + Math.sin(a) * r * 0.75;
      if (Math.abs(x - C) < 60 && y < mouthY - 20) continue;
      g.fillRect(x, y, 2.5, 2.5);
    }
  }
  if (f.blush !== false) {
    for (const s of [-1, 1]) {
      const gr = g.createRadialGradient(C + s * 142, eyeY + 80, 4, C + s * 142, eyeY + 80, 52);
      gr.addColorStop(0, f.blushColor || 'rgba(255,110,120,0.55)'); gr.addColorStop(1, 'rgba(255,110,120,0)');
      g.fillStyle = gr; ell(g, C + s * 142, eyeY + 80, 54, 40); g.fill();
    }
  }
  if (f.freckles) {
    g.fillStyle = shadeHex(skin, 0.68);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { ell(g, C + s * (92 + (i % 3) * 18 + (i * 7) % 9), eyeY + 52 + Math.floor(i / 3) * 14 + (i * 13) % 7, 3.2, 3); g.fill(); }
  }
  if (f.wrinkles) {
    g.strokeStyle = shadeHex(skin, 0.7); g.lineWidth = 4; g.lineCap = 'round';
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(C + s * (eyeDX + 48), eyeY - 8); g.lineTo(C + s * (eyeDX + 62), eyeY - 14); g.stroke();
      g.beginPath(); g.moveTo(C + s * (eyeDX + 48), eyeY + 6); g.lineTo(C + s * (eyeDX + 62), eyeY + 10); g.stroke();
      g.beginPath(); g.moveTo(C + s * 60, mouthY - 50); g.quadraticCurveTo(C + s * 90, mouthY - 20, C + s * 78, mouthY + 10); g.stroke();
    }
    g.beginPath(); g.moveTo(C - 40, C - 92); g.quadraticCurveTo(C, C - 100, C + 40, C - 92); g.stroke();
  }
  if (f.smudge) { g.fillStyle = 'rgba(40,40,40,0.35)'; ell(g, C + 120, eyeY + 80, 26, 14, 0.4); g.fill(); ell(g, C + 100, eyeY + 96, 14, 8, 0.2); g.fill(); }
  if (f.mole) { g.fillStyle = '#4a2a1e'; ell(g, C + 70, mouthY - 30, 5, 5); g.fill(); }
  if (f.tattooStar) { star(g, C - 122, eyeY + 58, 13, '#3d5fa8'); }
  if (f.sticker) { star(g, C + 122, eyeY + 56, 16, f.sticker); }

  // mask (domino) behind eyes
  if (f.mask) {
    g.fillStyle = f.mask;
    g.beginPath();
    g.moveTo(C - eyeDX - 92, eyeY - 20);
    g.quadraticCurveTo(C - eyeDX - 50, eyeY - 92, C, eyeY - 50);
    g.quadraticCurveTo(C + eyeDX + 50, eyeY - 92, C + eyeDX + 92, eyeY - 20);
    g.quadraticCurveTo(C + eyeDX + 88, eyeY + 70, C + eyeDX - 10, eyeY + 64);
    g.quadraticCurveTo(C, eyeY + 44, C - eyeDX + 10, eyeY + 64);
    g.quadraticCurveTo(C - eyeDX - 88, eyeY + 70, C - eyeDX - 92, eyeY - 20);
    g.fill();
    g.fillRect(0, eyeY - 26, C - eyeDX - 80, 30); g.fillRect(C + eyeDX + 80, eyeY - 26, S, 30);
    g.fillStyle = 'rgba(255,255,255,0.16)'; ell(g, C - eyeDX, eyeY - 46, 50, 9); g.fill(); ell(g, C + eyeDX, eyeY - 46, 50, 9); g.fill();
  }
  // ---- eyes ----
  const type = f.eyes || 'sleepy';
  const blink = expression === 'blink';
  const happy = expression === 'happy';
  const cold = expression === 'cold' || expression === 'hurt';
  for (const s of [-1, 1]) {
    if (f.eyepatch && s === -1) continue;
    const ex = C + s * eyeDX, ey = eyeY;
    let rx = 55 * (f.eyeSize || 1), ry = 64 * (f.eyeSize || 1);
    if (f.twitchy && s === 1) { rx *= 1.25; ry *= 1.25; }
    if (blink || type === 'squint' || (happy && type !== 'wide')) {
      g.strokeStyle = OUT; g.lineWidth = 8; g.lineCap = 'round';
      g.beginPath();
      if (happy || type === 'squint') { g.moveTo(ex - rx * 0.8, ey + 6); g.quadraticCurveTo(ex, ey - 26, ex + rx * 0.8, ey + 6); }
      else { g.moveTo(ex - rx * 0.85, ey + 4); g.quadraticCurveTo(ex, ey + 16, ex + rx * 0.85, ey + 4); }
      g.stroke();
      if (f.lashes) { g.lineWidth = 5; g.beginPath(); g.moveTo(ex + s * rx * 0.8, ey + 2); g.lineTo(ex + s * (rx * 0.8 + 12), ey - 8); g.stroke(); }
      continue;
    }
    // white
    g.fillStyle = '#ffffff'; ell(g, ex, ey, rx, ry); g.fill();
    g.lineWidth = 6; g.strokeStyle = OUT; g.stroke();
    // pupil
    let px = ex, py = ey + 8, pr = 12.5 * (f.pupil || 1);
    if (type === 'shifty') px += 18;
    if (type === 'cross') px -= s * 16;
    if (type === 'wide' || type === 'cute') pr *= 1.5;
    if (cold) pr *= 0.85;
    if (f.iris) { g.fillStyle = f.iris; ell(g, px, py, pr * 1.7, pr * 1.8); g.fill(); }
    g.fillStyle = '#16100c'; ell(g, px, py, pr, pr * 1.08); g.fill();
    g.fillStyle = '#ffffff'; ell(g, px + 4, py - 5, pr * 0.38, pr * 0.38); g.fill();
    if (type === 'cute') { ell(g, px - 5, py + 6, pr * 0.2, pr * 0.2); g.fill(); }
    // eyelid (skin-coloured cap over the top of the eye)
    let lid = { sleepy: 0.46, smug: 0.42, angry: 0.38, shifty: 0.36, tired: 0.55, deadpan: 0.5, wide: 0, cute: 0, cross: 0.12 }[type] ?? 0.4;
    if (cold) lid = Math.max(0, lid - 0.15);
    if (lid > 0) {
      g.save(); ell(g, ex, ey, rx + 3, ry + 3); g.clip();
      const tilt = type === 'angry' ? s * -0.28 : type === 'smug' ? s * 0.12 : 0;
      g.translate(ex, ey); g.rotate(tilt);
      const lidY = -ry + lid * ry * 2;
      g.fillStyle = f.lidColor || shadeHex(skin, 0.94);
      g.fillRect(-rx - 10, -ry - 20, rx * 2 + 20, lidY + ry + 20);
      g.strokeStyle = OUT; g.lineWidth = 7; g.beginPath(); g.moveTo(-rx - 4, lidY); g.lineTo(rx + 4, lidY); g.stroke();
      g.restore();
      g.lineWidth = 6; g.strokeStyle = OUT; ell(g, ex, ey, rx, ry); g.stroke();
    }
    if (type === 'tired') { g.strokeStyle = shadeHex(skin, 0.7); g.lineWidth = 4; g.beginPath(); g.arc(ex, ey + 18, rx * 0.8, 0.3, Math.PI - 0.3); g.stroke(); }
    if (f.lashes) { g.strokeStyle = OUT; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(ex + s * rx * 0.85, ey - ry * 0.45); g.lineTo(ex + s * (rx + 12), ey - ry * 0.75); g.stroke(); }
  }
  if (f.eyepatch) {
    const ex = C - eyeDX, ey = eyeY;
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 8;
    g.beginPath(); g.moveTo(0, ey - 90); g.lineTo(ex, ey); g.lineTo(S, ey - 110); g.stroke();
    g.fillStyle = '#1d1d1f'; ell(g, ex, ey + 2, 40, 40); g.fill();
  }

  // ---- brows ----
  const bt = f.brows || 'thick';
  if (bt !== 'none') {
    g.strokeStyle = f.browColor || f.hairColor || '#3a2618'; g.lineCap = 'round';
    g.lineWidth = { thick: 17, thin: 8, angry: 16, worried: 13, uni: 17, raised: 13, bushy: 24 }[bt] || 13;
    const by = eyeY - 74 - (cold ? 6 : 0) - (happy ? 6 : 0);
    if (bt === 'uni') { g.beginPath(); g.moveTo(C - eyeDX - 34, by + 4); g.quadraticCurveTo(C, by - 10, C + eyeDX + 42, by + 4); g.stroke(); }
    else for (const s of [-1, 1]) {
      const ex = C + s * eyeDX;
      g.beginPath();
      if (bt === 'angry') { g.moveTo(ex - s * 38, by + 16); g.lineTo(ex + s * 38, by - 8); }
      else if (bt === 'worried' || cold) { g.moveTo(ex - s * 38, by - 10); g.lineTo(ex + s * 38, by + 8); }
      else if (bt === 'raised' && s === 1) { g.moveTo(ex - 30, by - 4); g.quadraticCurveTo(ex, by - 26, ex + 30, by - 8); }
      else { g.moveTo(ex - 40, by + 4); g.quadraticCurveTo(ex, by - 12, ex + 40, by + 4); }
      g.stroke();
      if (bt === 'bushy') { g.lineWidth = 8; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(ex + k * 12, by); g.lineTo(ex + k * 14, by - 16); g.stroke(); } g.lineWidth = 22; }
      if (f.scar && s === 1) { // scar through right brow
        g.save(); g.strokeStyle = shadeHex(skin, 0.72); g.lineWidth = 5;
        g.beginPath(); g.moveTo(ex + 8, by - 30); g.lineTo(ex - 6, eyeY + 46); g.stroke();
        g.lineWidth = 3; for (let k = 0; k < 4; k++) { const yy = by - 18 + k * 22; g.beginPath(); g.moveTo(ex - 6 + k * -3, yy); g.lineTo(ex + 14 + k * -3, yy + 3); g.stroke(); }
        g.restore(); g.strokeStyle = f.browColor || f.hairColor || '#3a2618'; g.lineWidth = { thick: 15, thin: 7, angry: 14, worried: 11, uni: 15, raised: 11, bushy: 22 }[bt] || 12;
      }
    }
  }

  // ---- mouth ----
  let mt = f.mouth || 'smirk';
  if (expression === 'cold') mt = 'gritted';
  if (expression === 'happy') mt = mt === 'gap' || mt === 'tongue' ? mt : 'grin';
  if (expression === 'hurt') mt = 'o';
  const mw = 56 * (f.mouthW || 1);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const inside = '#7a2a2a', tongue = '#e2777a';
  if (mt === 'smirk') {
    g.strokeStyle = OUT; g.lineWidth = 8;
    g.beginPath(); g.moveTo(C - mw * 0.9, mouthY); g.quadraticCurveTo(C, mouthY + 14, C + mw, mouthY - 16); g.stroke();
  } else if (mt === 'flat') {
    g.strokeStyle = OUT; g.lineWidth = 8; g.beginPath(); g.moveTo(C - mw * 0.7, mouthY); g.lineTo(C + mw * 0.7, mouthY + 2); g.stroke();
  } else if (mt === 'frown') {
    g.strokeStyle = OUT; g.lineWidth = 8; g.beginPath(); g.moveTo(C - mw * 0.8, mouthY + 10); g.quadraticCurveTo(C, mouthY - 14, C + mw * 0.8, mouthY + 10); g.stroke();
  } else if (mt === 'o') {
    g.fillStyle = inside; ell(g, C, mouthY, 16, 20); g.fill(); g.strokeStyle = OUT; g.lineWidth = 6; g.stroke();
  } else if (mt === 'gritted') { // chattering teeth (cold!)
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(C - mw * 1.05, mouthY - 20, mw * 2.1, 40, 14); g.fill();
    g.strokeStyle = OUT; g.lineWidth = 6; g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(C - mw * 1.05, mouthY); g.lineTo(C + mw * 1.05, mouthY);
    for (let i = -3; i <= 3; i++) { g.moveTo(C + i * mw * 0.28, mouthY - 20); g.lineTo(C + i * mw * 0.28, mouthY + 20); }
    g.stroke();
  } else { // open mouths: gap, grin, buck, snaggle, gold, tongue
    const open = mt === 'grin' || mt === 'gold' ? 30 : 34;
    g.fillStyle = inside;
    g.beginPath(); g.moveTo(C - mw, mouthY - 10); g.quadraticCurveTo(C, mouthY - 2, C + mw, mouthY - 14);
    g.quadraticCurveTo(C + mw * 0.6, mouthY + open, C, mouthY + open); g.quadraticCurveTo(C - mw * 0.6, mouthY + open, C - mw, mouthY - 10); g.fill();
    g.save(); g.clip();
    // tongue
    g.fillStyle = tongue; ell(g, C + 6, mouthY + open, mw * 0.55, 18); g.fill();
    // teeth
    g.fillStyle = '#ffffff';
    if (mt === 'grin' || mt === 'gold') { g.fillRect(C - mw, mouthY - 24, mw * 2, 22); if (mt === 'gold') { g.fillStyle = '#f2c230'; g.fillRect(C + 6, mouthY - 22, 16, 20); } g.strokeStyle = '#d8d0c8'; g.lineWidth = 2; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(C + i * 13, mouthY - 22); g.lineTo(C + i * 13, mouthY); g.stroke(); } }
    if (mt === 'gap') { g.beginPath(); g.roundRect(C - 26, mouthY - 22, 20, 22, 4); g.roundRect(C + 4, mouthY - 22, 20, 22, 4); g.fill(); }
    if (mt === 'buck') { g.beginPath(); g.roundRect(C - 20, mouthY - 18, 19, 30, 5); g.roundRect(C + 1, mouthY - 18, 19, 30, 5); g.fill(); g.strokeStyle = '#c9c0b8'; g.lineWidth = 2; g.stroke(); }
    if (mt === 'snaggle') { g.beginPath(); g.roundRect(C + 10, mouthY - 20, 18, 26, 4); g.fill(); }
    g.restore();
    if (mt === 'tongue') { g.fillStyle = tongue; g.beginPath(); g.roundRect(C - 4, mouthY + 4, 34, 34, 14); g.fill(); g.strokeStyle = OUT; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#c0505a'; g.lineWidth = 3; g.beginPath(); g.moveTo(C + 13, mouthY + 10); g.lineTo(C + 13, mouthY + 28); g.stroke(); }
    g.strokeStyle = OUT; g.lineWidth = 7;
    g.beginPath(); g.moveTo(C - mw, mouthY - 10); g.quadraticCurveTo(C, mouthY - 2, C + mw, mouthY - 14);
    g.quadraticCurveTo(C + mw * 0.6, mouthY + open, C, mouthY + open); g.quadraticCurveTo(C - mw * 0.6, mouthY + open, C - mw, mouthY - 10); g.stroke();
    if (mt === 'snaggle') { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(C - 24, mouthY - 8); g.lineTo(C - 12, mouthY - 7); g.lineTo(C - 18, mouthY + 12); g.fill(); g.strokeStyle = OUT; g.lineWidth = 3; g.stroke(); }
  }
  if (f.lipstick && !['gritted'].includes(mt)) { g.strokeStyle = f.lipstick; g.lineWidth = 5; g.beginPath(); g.moveTo(C - mw * 0.9, mouthY - 6); g.quadraticCurveTo(C, mouthY + 4, C + mw * 0.9, mouthY - 10); g.stroke(); }
  // facial hair (drawn over the mouth area)
  const fh = f.hairColor || '#3a2618';
  if (f.mustache) {
    g.fillStyle = f.mustacheColor || fh;
    const my = mouthY - 26;
    g.beginPath();
    if (f.mustache === 'pencil') { g.fillRect(C - 42, my + 6, 84, 7); }
    else if (f.mustache === 'handlebar') {
      g.moveTo(C, my - 6); g.quadraticCurveTo(C - 40, my - 14, C - 70, my + 4); g.quadraticCurveTo(C - 92, my - 4, C - 86, my - 26); g.quadraticCurveTo(C - 76, my + 18, C - 40, my + 14); g.quadraticCurveTo(C - 10, my + 14, C, my + 6);
      g.quadraticCurveTo(C + 10, my + 14, C + 40, my + 14); g.quadraticCurveTo(C + 76, my + 18, C + 86, my - 26); g.quadraticCurveTo(C + 92, my - 4, C + 70, my + 4); g.quadraticCurveTo(C + 40, my - 14, C, my - 6); g.fill();
    } else if (f.mustache === 'walrus') {
      g.moveTo(C - 70, my + 30); g.quadraticCurveTo(C - 70, my - 22, C, my - 16); g.quadraticCurveTo(C + 70, my - 22, C + 70, my + 30); g.quadraticCurveTo(C + 30, my + 12, C, my + 18); g.quadraticCurveTo(C - 30, my + 12, C - 70, my + 30); g.fill();
      g.strokeStyle = shadeHexAny(f.mustacheColor || fh, 0.8); g.lineWidth = 3; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(C + i * 13, my - 8); g.lineTo(C + i * 15, my + 16); g.stroke(); }
    } else { // brush
      g.roundRect(C - 48, my - 4, 96, 22, 11); g.fill();
    }
  }
  if (f.beard) {
    g.fillStyle = f.beardColor || fh;
    if (f.beard === 'goatee') { g.beginPath(); g.moveTo(C - 24, mouthY + 30); g.quadraticCurveTo(C, mouthY + 90, C + 24, mouthY + 30); g.quadraticCurveTo(C, mouthY + 40, C - 24, mouthY + 30); g.fill(); }
    else if (f.beard === 'chin') { ell(g, C, mouthY + 52, 34, 16); g.fill(); }
    else { // full beard framing the face
      g.beginPath();
      g.moveTo(C - 190, C - 10); g.quadraticCurveTo(C - 200, C + 230, C, C + 250); g.quadraticCurveTo(C + 200, C + 230, C + 190, C - 10);
      g.lineTo(C + 150, C + 30); g.quadraticCurveTo(C + 120, mouthY + 44, C, mouthY + 44); g.quadraticCurveTo(C - 120, mouthY + 44, C - 150, C + 30); g.closePath(); g.fill();
      g.strokeStyle = shadeHexAny(f.beardColor || fh, 0.78); g.lineWidth = 4;
      for (let i = 0; i < 40; i++) { const a = Math.PI * (0.1 + 0.8 * Math.random()); const r = 150 + Math.random() * 70; g.beginPath(); g.moveTo(C + Math.cos(a) * r, C + 40 + Math.sin(a) * r * 0.8); g.lineTo(C + Math.cos(a) * (r + 18), C + 40 + Math.sin(a) * (r + 18) * 0.8); g.stroke(); }
    }
  }
  if (f.bandaid) {
    g.save(); g.translate(C - 118, eyeY + 74); g.rotate(-0.5);
    g.fillStyle = '#f0c9a0'; g.beginPath(); g.roundRect(-30, -11, 60, 22, 10); g.fill();
    g.fillStyle = '#e3b083'; g.fillRect(-10, -11, 20, 22);
    g.fillStyle = '#c9946a'; for (const d of [[-4, -4], [4, 4], [-4, 4], [4, -4]]) { ell(g, d[0], d[1], 1.6, 1.6); g.fill(); }
    g.restore();
  }
  if (expression === 'cold') { // little frost on cheeks
    g.fillStyle = 'rgba(200,230,255,0.45)';
    for (const s of [-1, 1]) { ell(g, C + s * 130, eyeY + 75, 36, 24); g.fill(); }
  }
  return canvas;
}
function shadeHexAny(c, f) { return c.startsWith('#') ? shadeHex(c, f) : c; }
function star(g, x, y, r, col) {
  g.fillStyle = col; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
