// Hand-drawn style village map (M). Click to drop a pin; the compass gold needle follows it.
import { WORLD } from '../world/village.js';

export class MapView {
  constructor(game) {
    this.game = game;
    this.root = document.createElement('div'); this.root.id = 'map'; this.root.className = 'ui hidden';
    this.canvas = document.createElement('canvas'); this.root.appendChild(this.canvas);
    this.legend = document.createElement('div'); this.legend.className = 'legend out-s';
    this.legend.innerHTML = 'Click to place a pin &nbsp;•&nbsp; <b>M</b> / <b>Esc</b> to close';
    this.root.appendChild(this.legend);
    document.body.appendChild(this.root);
    this.open = false;
    this.canvas.addEventListener('mousedown', e => this.click(e));
    this.canvas.addEventListener('touchstart', e => { const t = e.changedTouches[0]; this.click({ clientX: t.clientX, clientY: t.clientY }); e.preventDefault(); }, { passive: false });
    this.root.addEventListener('mousedown', e => { if (e.target === this.root) this.game.toggleMap(false); });
    this.paper = null;
  }
  show(on) {
    this.open = on; this.root.classList.toggle('hidden', !on);
    if (on) { const s = Math.floor(Math.min(innerWidth * 0.86, innerHeight * 0.84)); this.canvas.width = this.canvas.height = s; this.S = s; this.paper = null; this.draw(); }
  }
  click(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * WORLD, z = (e.clientY - r.top) / r.height * WORLD;
    const g = this.game;
    if (g.pin && Math.hypot(g.pin.x - x, g.pin.z - z) < 4) g.pin = null; else g.pin = { x, z };
    this.draw();
  }
  makePaper() {
    const S = this.S, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.75); grd.addColorStop(0, '#f6f1e3'); grd.addColorStop(1, '#e2d6b8');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(120,90,40,${Math.random() * 0.05})`; g.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
    g.strokeStyle = 'rgba(90,120,160,0.12)'; g.lineWidth = 1;
    for (let i = 0; i <= 16; i++) { const p = i / 16 * S; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke(); }
    // forest ring
    const k = S / WORLD;
    const w = this.game.world;
    g.fillStyle = 'rgba(60,110,70,0.55)';
    for (const t of w.trees || []) { g.beginPath(); g.arc(t[0] * k, t[1] * k, 1.6 * k, 0, 7); g.fill(); }
    // streets (snowed in)
    g.strokeStyle = 'rgba(160,180,205,0.5)'; g.lineWidth = 9 * k; g.lineCap = 'round';
    g.beginPath(); g.moveTo(64 * k, 14 * k); g.lineTo(64 * k, 116 * k); g.moveTo(14 * k, 64 * k); g.lineTo(116 * k, 64 * k); g.stroke();
    return c;
  }
  draw() {
    if (!this.open) return;
    const g = this.canvas.getContext('2d'), S = this.S, k = S / WORLD, G = this.game, w = G.world;
    if (!this.paper) this.paper = this.makePaper();
    g.drawImage(this.paper, 0, 0);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const font = (px) => `${Math.round(px)}px "Lilita One", sans-serif`;
    // helipad
    const hp = w.helipad;
    g.fillStyle = '#5a6068'; g.strokeStyle = '#2a2230'; g.lineWidth = 3;
    g.fillRect((hp.x - hp.size / 2) * k, (hp.z - hp.size / 2) * k, hp.size * k, hp.size * k); g.strokeRect((hp.x - hp.size / 2) * k, (hp.z - hp.size / 2) * k, hp.size * k, hp.size * k);
    g.fillStyle = '#ffd23f'; g.font = font(hp.size * k * 0.6); g.fillText('H', hp.x * k, hp.z * k + 2);
    this.label(g, 'HELIPAD', hp.x * k, (hp.z + hp.size / 2 + 2.5) * k, font(S * 0.024), G.team.called ? '#c0392b' : '#2a2230');
    // buildings
    for (const b of w.buildings) {
      const known = G.discovered.has(b.id) || b.type === 'hideout' || b.type === 'ranger';
      g.save(); g.translate(b.x * k, b.z * k); g.rotate(-b.rot);
      g.fillStyle = known ? '#' + b.roof.toString(16).padStart(6, '0') : '#b8b2a4';
      g.strokeStyle = '#2a2230'; g.lineWidth = 3;
      roundRect(g, -b.w / 2 * k, -b.d / 2 * k, b.w * k, b.d * k, 4); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-b.w / 2 * k + 4, 0); g.lineTo(b.w / 2 * k - 4, 0); g.stroke();
      // door marker
      g.fillStyle = '#ffd23f'; g.fillRect(-0.6 * k, b.d / 2 * k - 2, 1.2 * k, 4);
      g.restore();
      const name = b.type === 'hideout' ? 'HIDEOUT' : known ? b.name.toUpperCase() : '?';
      this.label(g, name, b.x * k, b.z * k, font(S * (known ? 0.02 : 0.03)), b.type === 'hideout' ? '#c0392b' : '#fff', true);
      if (b.stove != null && w.fires[b.stove] && w.fires[b.stove].lit) { g.font = font(S * 0.022); g.fillText('🔥', b.x * k + b.w * k * 0.35, b.z * k - b.d * k * 0.3); }
    }
    // landmarks
    for (const l of w.landmarks) {
      if (l.icon === 'fire') { g.font = font(S * 0.03); g.fillText(w.fires[0] && w.fires[0].lit ? '🔥' : '🪵', l.x * k, l.z * k); this.label(g, 'TOWN SQUARE', l.x * k, (l.z + 4.5) * k, font(S * 0.02), '#2a2230'); }
      if (l.icon === 'tower') { g.font = font(S * 0.03); g.fillText('🗼', l.x * k, l.z * k); }
    }
    // fires (lit)
    for (const f of w.fires) if (f.lit && f.kind !== 'stove' && f.kind !== 'bonfire') { g.font = font(S * 0.02); g.fillText('🔥', f.x * k, f.z * k); }
    // known part / clue locations
    for (const m of G.knownSpots()) {
      g.fillStyle = '#ffd23f'; g.strokeStyle = '#2a2230'; g.lineWidth = 3;
      g.beginPath(); g.arc(m.x * k, m.z * k - 14, 11, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#2a2230'; g.font = font(16); g.fillText(m.icon || '!', m.x * k, m.z * k - 13);
    }
    // radio
    if (w.radio) { g.font = font(S * 0.03); g.fillText('📻', w.radio.x * k, w.radio.z * k); }
    // crew
    for (const bot of G.bots) {
      const p = bot.pos;
      if (bot.state === 'trapped') { g.font = font(S * 0.028); g.fillText(bot.heard ? '🆘' : '❔', p.x * k, p.z * k); continue; }
      g.fillStyle = bot.frozen ? '#7fd3ff' : '#3fbf60'; g.strokeStyle = '#2a2230'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(p.x * k, p.z * k, 6, 0, 7); g.fill(); g.stroke();
    }
    // other players
    for (const r of G.remotes.values()) {
      g.fillStyle = '#4fa8e8'; g.strokeStyle = '#2a2230'; g.lineWidth = 3;
      g.beginPath(); g.arc(r.pos.x * k, r.pos.z * k, 7, 0, 7); g.fill(); g.stroke();
      this.label(g, r.name, r.pos.x * k, r.pos.z * k - 16, font(14), '#fff', true);
    }
    // pin
    if (G.pin) {
      g.fillStyle = '#e8433a'; g.strokeStyle = '#2a2230'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(G.pin.x * k, G.pin.z * k); g.arc(G.pin.x * k, G.pin.z * k - 20, 10, Math.PI * 0.75, Math.PI * 2.25); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(G.pin.x * k, G.pin.z * k - 20, 4, 0, 7); g.fill();
    }
    // you (arrow)
    const P = G.player;
    g.save(); g.translate(P.pos.x * k, P.pos.z * k); g.rotate(-P.yaw);
    g.fillStyle = '#ff5a4e'; g.strokeStyle = '#2a2230'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); g.fill(); g.stroke();
    g.restore();
    this.label(g, 'YOU', P.pos.x * k, P.pos.z * k + 20, font(15), '#ff5a4e', true);
    // compass rose
    g.save(); g.translate(S - 50, 50);
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.strokeStyle = '#2a2230'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 32, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#e8433a'; g.beginPath(); g.moveTo(0, -26); g.lineTo(7, 0); g.lineTo(-7, 0); g.fill();
    g.fillStyle = '#2a2230'; g.beginPath(); g.moveTo(0, 26); g.lineTo(7, 0); g.lineTo(-7, 0); g.fill();
    g.font = font(16); g.fillStyle = '#2a2230'; g.fillText('N', 0, -40 + 3);
    g.restore();
    // title
    this.label(g, 'FROSTBURY  ·  VILLAGE MAP', S / 2, 22, font(S * 0.034), '#fff', true);
  }
  label(g, text, x, y, font, color, outline = true) {
    g.font = font; g.lineJoin = 'round';
    if (outline) { g.strokeStyle = '#2a2230'; g.lineWidth = 5; g.strokeText(text, x, y); }
    g.fillStyle = color; g.fillText(text, x, y);
  }
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
