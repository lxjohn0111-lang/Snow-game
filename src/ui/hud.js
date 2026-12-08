// In-game HUD: bars, hotbar, prompts, case file, toasts, title cards, overlays, nametags & speech bubbles.
import { ITEMS, icon } from '../items.js';
import { fmtTime, clamp } from '../util.js';

const SVG = {
  heart: `<svg viewBox="0 0 32 32"><path d="M16 28 C6 21 2 15 2 10 A7 7 0 0 1 16 7 A7 7 0 0 1 30 10 C30 15 26 21 16 28Z" fill="#ff5a4e" stroke="#2a2230" stroke-width="3" stroke-linejoin="round"/><ellipse cx="10" cy="11" rx="3" ry="2" fill="#fff" opacity=".6"/></svg>`,
  bread: `<svg viewBox="0 0 32 32"><path d="M4 16 C4 9 10 7 16 7 C22 7 28 9 28 16 L27 25 L5 25Z" fill="#f2a64a" stroke="#2a2230" stroke-width="3" stroke-linejoin="round"/><path d="M11 12 l3 5 M16 11 l3 5 M21 12 l3 5" stroke="#b8651e" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  ice: `<svg viewBox="0 0 32 32"><path d="M6 11 L16 6 L26 11 L26 22 L16 27 L6 22Z" fill="#9fe4ff" stroke="#2a2230" stroke-width="3" stroke-linejoin="round"/><path d="M6 11 L16 16 L26 11 M16 16 V27" stroke="#2a2230" stroke-width="2.4" fill="none"/><path d="M9 14 L13 16" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  shovel: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g transform="rotate(-35 32 32)"><rect x="29" y="4" width="6" height="34" rx="3" fill="#a8743f" stroke="#2a2230" stroke-width="3"/><rect x="24" y="2" width="16" height="6" rx="3" fill="#2a2230"/><path d="M18 38 H46 V50 C46 58 40 62 32 62 C24 62 18 58 18 50Z" fill="#59606a" stroke="#2a2230" stroke-width="3" stroke-linejoin="round"/></g></svg>`,
};

function el(tag, cls, html, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }

export class HUD {
  constructor() {
    const root = this.root = el('div', 'ui', null, document.body); root.id = 'hud';
    // overlays first (under widgets)
    this.vig = el('div', 'ov keep', null, root); this.vig.id = 'vig';
    this.warmov = el('div', 'ov keep', null, root); this.warmov.id = 'warmov';
    this.frost = el('div', 'ov keep', null, root); this.frost.id = 'frost'; this.frost.style.backgroundImage = `url(${frostImage()})`;
    this.whiteout = el('div', 'ov keep', null, root); this.whiteout.id = 'whiteout';
    this.dmg = el('div', 'ov keep', null, root); this.dmg.id = 'dmg';
    this.tagLayer = el('div', 'tags', null, root);
    // bars
    const bars = el('div', 'bars', null, root);
    this.bars = {};
    for (const [k, ic] of [['health', 'heart'], ['hunger', 'bread'], ['warmth', 'ice']]) {
      const row = el('div', 'barrow', null, bars);
      el('div', 'bicon', SVG[ic], row);
      const b = el('div', 'bar ' + k, '<div class="fill"></div>', row);
      this.bars[k] = { bar: b, fill: b.firstChild, v: -1 };
    }
    this.buffs = el('div', 'buffs out-s', null, bars);
    // hotbar
    this.hotbar = el('div', 'hotbar out-s', null, root);
    this.itemName = el('div', 'itemname out', '', root);
    this._hbKey = '';
    // crosshair + prompt
    this.cross = el('div', 'crosshair', null, root);
    this.prompt = el('div', 'prompt out', '', root);
    this._promptKey = '';
    // objectives
    this.obj = el('div', 'objectives out-s', null, root);
    this._objKey = '';
    // top center / right
    this.top = el('div', 'topcenter out', null, root);
    this.topR = el('div', 'topright out', null, root);
    this.lootEl = el('div', 'loot', '<span class="bag">💰</span><span class="v">0</span>', this.topR);
    this.crewEl = el('div', 'crew', null, this.topR);
    this.weatherEl = el('div', 'weather out-s', '', this.topR);
    this._crewKey = '';
    this.toasts = el('div', 'toasts out-s', null, root);
    this.card = el('div', 'card out keep hidden', '<div class="big"></div><div class="small"></div>', root);
    this.hintEl = el('div', 'hint out hidden', '', root);
    this.clickStart = el('div', 'clickstart out keep hidden', 'Click to play', root);
    this.fade = el('div', 'ov keep', null, root); this.fade.id = 'fade';
    this.tags = new Map(); this.bubbles = new Map();
  }
  show(on) { this.root.classList.toggle('off', !on); }
  setBars(p) {
    for (const k of ['health', 'hunger', 'warmth']) {
      const v = Math.round(p[k]); const b = this.bars[k];
      if (v === b.v) continue; b.v = v;
      b.fill.style.width = clamp(v, 0, 100) + '%';
      b.bar.classList.toggle('low', v < 25);
    }
  }
  setBuffs(list) {
    const key = list.join('|'); if (key === this._buffKey) return; this._buffKey = key;
    this.buffs.innerHTML = list.map(b => `<span class="buff">${b}</span>`).join('');
  }
  setHotbar(player) {
    const sl = player.slots;
    const key = player.sel + '|' + (player.bigShovel ? 1 : 0) + '|' + sl.map(s => s ? s.id + s.n + ':' + (s.uses | 0) : '-').join(',');
    if (key === this._hbKey) return; const prevSel = this._sel; this._hbKey = key; this._sel = player.sel;
    let h = `<div class="slot fixed ${player.sel === 0 ? 'sel' : ''}"><img src="${player.bigShovel ? icon('bigshovel') : 'data:image/svg+xml;utf8,' + encodeURIComponent(SVG.shovel)}"><span class="k">1</span></div>`;
    sl.forEach((s, i) => {
      let inner = `<span class="k">${i + 2}</span>`;
      if (s) {
        inner += `<img src="${icon(s.id)}">`;
        if (s.n > 1) inner += `<span class="n">${s.n}</span>`;
        if (s.id === 'blowtorch') inner += `<span class="u"><i style="width:${s.uses}%"></i></span>`;
        if (s.id === 'matches') inner += `<span class="u"><i style="width:${(s.uses || 3) / 3 * 100}%"></i></span>`;
      }
      h += `<div class="slot ${player.sel === i + 1 ? 'sel' : ''}">${inner}</div>`;
    });
    this.hotbar.innerHTML = h;
    if (prevSel !== player.sel) {
      const it = player.selItem; const name = player.sel === 0 ? (player.bigShovel ? 'Big Shovel' : 'Shovel') : it ? ITEMS[it.id].name : 'Empty pocket';
      this.itemName.textContent = name; this.itemName.style.opacity = 1;
      clearTimeout(this._inT); this._inT = setTimeout(() => this.itemName.style.opacity = 0, 1400);
    }
  }
  // p: null or {key, text, sub, progress}
  setPrompt(p) {
    const key = p ? p.key + p.text + (p.sub || '') + (p.progress > 0 ? 'P' : '') : '';
    this.cross.classList.toggle('act', !!p);
    if (key !== this._promptKey) {
      this._promptKey = key;
      if (!p) { this.prompt.innerHTML = ''; }
      else this.prompt.innerHTML = `<div class="key">${p.key}<svg class="ring" viewBox="0 0 58 58"><circle cx="29" cy="29" r="25" fill="none" stroke="#ffd23f" stroke-width="6" stroke-dasharray="157" stroke-dashoffset="157" stroke-linecap="round" transform="rotate(-90 29 29)"/></svg></div><div class="lines"><span>${p.text}</span>${p.sub ? `<span class="sub">${p.sub}</span>` : ''}</div>`;
    }
    if (p) { const c = this.prompt.querySelector('circle'); if (c) { const pr = clamp(p.progress || 0, 0, 1); c.setAttribute('stroke-dashoffset', 157 * (1 - pr)); c.style.display = pr > 0.01 ? '' : 'none'; } }
  }
  setObjectives(caseNo, title, list) {
    const key = caseNo + title + JSON.stringify(list); if (key === this._objKey) return; this._objKey = key;
    let h = `<div class="head">📁 CASE FILE <span class="case">#${caseNo} ${title}</span></div>`;
    let open = 0;
    for (const o of list) h += `<div class="obj ${o.done ? 'done' : (open++ >= 2 ? 'later' : '')} ${o.opt ? 'opt' : ''} ${o.cur ? 'cur' : ''}"><span class="box">${o.done ? '✔' : ''}</span><span class="t">${o.text}${o.prog ? `<span class="p">${o.prog}</span>` : ''}</span></div>`;
    this.obj.innerHTML = h;
  }
  setTop(items) { // [{text, cls}]
    const key = JSON.stringify(items); if (key === this._topKey) return; this._topKey = key;
    this.top.innerHTML = items.map(i => `<div class="pill ${i.cls || ''}">${i.text}</div>`).join('');
  }
  setLoot(v) { if (v !== this._loot) { this._loot = v; this.lootEl.querySelector('.v').textContent = v; } }
  setWeather(t) { if (t !== this._weather) { this._weather = t; this.weatherEl.textContent = t; } }
  setCrew(list) { // [{portrait, state:'missing'|'ok'|'frozen', warmth}]
    const key = list.map(c => c.state + (c.portrait ? 1 : 0) + Math.round(c.warmth / 10)).join(','); if (key === this._crewKey) return; this._crewKey = key;
    this.crewEl.innerHTML = list.map(c => `<div class="crewicon ${c.state}">${c.portrait ? `<img src="${c.portrait}">` : ''}${c.state === 'missing' ? '<span class="q out-s">?</span>' : ''}<span class="w"><i style="width:${c.state === 'missing' ? 0 : c.warmth}%"></i></span></div>`).join('');
  }
  toast(text, iconId = null, cls = '') {
    const t = el('div', 'toast ' + cls, (iconId ? `<img src="${icon(iconId) || ''}">` : '') + `<span>${text}</span>`, this.toasts);
    if (this.toasts.children.length > 6) this.toasts.firstChild.remove();
    setTimeout(() => { t.style.opacity = 0; t.style.transform = 'translateX(30px)'; }, 3000);
    setTimeout(() => t.remove(), 3600);
  }
  showCard(big, small = '', dur = 3.2) {
    this.card.querySelector('.big').innerHTML = big; this.card.querySelector('.small').innerHTML = small;
    this.card.classList.remove('hidden', 'show'); void this.card.offsetWidth; this.card.classList.add('show');
    clearTimeout(this._cardT); this._cardT = setTimeout(() => this.card.classList.add('hidden'), dur * 1000);
  }
  hint(html) { if (!html) { this.hintEl.classList.add('hidden'); this._hint = ''; return; } if (html === this._hint) return; this._hint = html; this.hintEl.innerHTML = html; this.hintEl.classList.remove('hidden'); }
  setOverlays(o) {
    this.frost.style.opacity = o.frost.toFixed(3);
    this.whiteout.style.opacity = o.whiteout.toFixed(3);
    this.warmov.style.opacity = o.warm.toFixed(3);
  }
  flash(kind) { this.dmg.style.opacity = 0.9; clearTimeout(this._dT); this._dT = setTimeout(() => this.dmg.style.opacity = 0, 250); }
  fadeTo(v) { this.fade.style.opacity = v; }

  // ---- world-anchored labels ----
  // entries: [{id, x, y, z, name, sub, warmth, color}]
  updateTags(cam, entries, w, h) {
    const seen = new Set();
    for (const e of entries) {
      const p = project(cam, e.x, e.y, e.z, w, h);
      let t = this.tags.get(e.id);
      if (!p || p.d > (e.range || 40)) { if (t) t.style.display = 'none'; seen.add(e.id); continue; }
      if (!t) { t = el('div', 'tag out-s', '', this.tagLayer); this.tags.set(e.id, t); t._k = ''; }
      const key = e.name + '|' + (e.sub || '') + '|' + (e.warmth != null ? Math.round(e.warmth / 5) : '') + (e.color || '');
      if (key !== t._k) { t._k = key; t.innerHTML = `<div class="nm" style="${e.color ? 'color:' + e.color : ''}">${e.name}</div>${e.sub ? `<div class="st">${e.sub}</div>` : ''}${e.warmth != null ? `<div class="hpbar"><i style="width:${e.warmth}%"></i></div>` : ''}`; }
      t.style.display = ''; t.style.left = p.x + 'px'; t.style.top = p.y + 'px';
      const sc = clamp(1.3 - p.d / 30, 0.55, 1.1); t.style.transform = `translate(-50%,-100%) scale(${sc.toFixed(2)})`;
      seen.add(e.id);
    }
    for (const [id, t] of this.tags) if (!seen.has(id)) { t.remove(); this.tags.delete(id); }
  }
  say(id, text, dur = 3.5) {
    let b = this.bubbles.get(id);
    if (b) b.el.remove();
    const e = el('div', 'bubble', text, this.tagLayer);
    b = { el: e, until: performance.now() + dur * 1000 }; this.bubbles.set(id, b);
  }
  updateBubbles(cam, anchors, w, h) { // anchors: Map id -> {x,y,z}
    const now = performance.now();
    for (const [id, b] of this.bubbles) {
      const a = anchors.get(id);
      if (now > b.until || !a) { b.el.remove(); this.bubbles.delete(id); continue; }
      const p = project(cam, a.x, a.y, a.z, w, h);
      if (!p || p.d > 30) { b.el.style.display = 'none'; continue; }
      b.el.style.display = ''; b.el.style.left = p.x + 'px'; b.el.style.top = (p.y - 34) + 'px';
    }
  }
}

import * as THREE from 'three';
const _p = new THREE.Vector3();
export function project(cam, x, y, z, w, h) {
  _p.set(x, y, z);
  const d = _p.distanceTo(cam.position);
  _p.project(cam);
  if (_p.z > 1 || _p.z < -1) return null;
  return { x: (_p.x * 0.5 + 0.5) * w, y: (-_p.y * 0.5 + 0.5) * h, d };
}

function frostImage() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 288; const g = c.getContext('2d');
  const grd = g.createRadialGradient(256, 144, 80, 256, 144, 300);
  grd.addColorStop(0, 'rgba(220,240,255,0)'); grd.addColorStop(0.6, 'rgba(200,230,255,0.25)'); grd.addColorStop(1, 'rgba(235,248,255,0.95)');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 288);
  // ice crystals from edges
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.4;
  const branch = (x, y, a, len, depth) => {
    if (depth <= 0 || len < 3) return;
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    branch(x2, y2, a + 0.5 + Math.random() * 0.3, len * 0.6, depth - 1);
    branch(x2, y2, a - 0.5 - Math.random() * 0.3, len * 0.6, depth - 1);
    branch(x2, y2, a + (Math.random() - 0.5) * 0.3, len * 0.75, depth - 1);
  };
  for (let i = 0; i < 70; i++) {
    const side = i % 4; let x, y, a;
    if (side === 0) { x = Math.random() * 512; y = 0; a = Math.PI / 2; } else if (side === 1) { x = Math.random() * 512; y = 288; a = -Math.PI / 2; }
    else if (side === 2) { x = 0; y = Math.random() * 288; a = 0; } else { x = 512; y = Math.random() * 288; a = Math.PI; }
    branch(x, y, a + (Math.random() - 0.5) * 0.8, 14 + Math.random() * 26, 4);
  }
  return c.toDataURL();
}
