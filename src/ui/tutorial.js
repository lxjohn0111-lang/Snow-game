// Interactive first-case tutorial. One small step at a time, told with pictures instead of sentences:
// the key / mouse button / touch button to press, two or three words, a bouncing marker on the thing to use,
// and a tick when it's done. Short tips pop up when the player gets cold or hungry.
import * as THREE from 'three';
import { Input } from '../input.js';
import { Audio } from '../audio.js';
import { Profile } from '../save.js';
import { ITEMS } from '../items.js';

const INK = '#2a2230', GOLD = '#ffd23f', CREAM = '#fff8ec';

// ---------- glyphs: what to press ----------
const key = (k, cls = '') => `<span class="tk ${cls}">${k}</span>`;
const mouse = (btn) => {
  const L = btn === 'L' ? GOLD : CREAM, R = btn === 'R' ? GOLD : CREAM;
  const arrows = btn === 'move' ? `<path d="M3 30 l-7 0 m3 -4 l-4 4 l4 4 M49 30 l7 0 m-3 -4 l4 4 l-4 4" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  return `<svg class="tg mouse" viewBox="-10 0 66 64"><rect x="6" y="6" width="34" height="52" rx="17" fill="${CREAM}" stroke="${INK}" stroke-width="4"/>
    <path d="M6 26 V23 A17 17 0 0 1 23 6 V26Z" fill="${L}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M40 26 V23 A17 17 0 0 0 23 6 V26Z" fill="${R}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>${arrows}</svg>`;
};
const wasd = () => `<span class="wasd">${key('W')}<br>${key('A')}${key('S')}${key('D')}</span>`;
const stick = () => `<svg class="tg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="rgba(255,248,236,.55)" stroke="${INK}" stroke-width="4"/><circle cx="38" cy="26" r="12" fill="${GOLD}" stroke="${INK}" stroke-width="4"/></svg>`;
const drag = () => `<svg class="tg" viewBox="0 0 64 64"><path d="M8 34 C20 22 44 22 56 34" stroke="${INK}" stroke-width="4" fill="none" stroke-dasharray="5 6" stroke-linecap="round"/><path d="M8 34 l2 -9 M8 34 l9 1 M56 34 l-2 -9 M56 34 l-9 1" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="38" r="9" fill="${GOLD}" stroke="${INK}" stroke-width="4"/></svg>`;
const tbtn = (t) => `<span class="tk round">${t}</span>`;
const hold = (g) => `<span class="holdg">${g}<i>HOLD</i></span>`;

// ---------- pictures: what it's about ----------
export const PIC = {
  clue: `<svg viewBox="0 0 64 64"><g transform="rotate(-8 32 32)"><rect x="12" y="8" width="34" height="44" rx="4" fill="#fff3cf" stroke="${INK}" stroke-width="4"/><path d="M19 19 H39 M19 27 H39 M19 35 H31" stroke="#b9a27a" stroke-width="3.5" stroke-linecap="round"/></g><circle cx="42" cy="40" r="10" fill="#bfe8ff" stroke="${INK}" stroke-width="4"/><path d="M49 47 L57 55" stroke="${INK}" stroke-width="6" stroke-linecap="round"/></svg>`,
  radio: `<svg viewBox="0 0 64 64"><path d="M40 20 L50 4" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="4" r="3.5" fill="#ff5a4e" stroke="${INK}" stroke-width="2.5"/><rect x="6" y="20" width="52" height="36" rx="7" fill="#7fd3ff" stroke="${INK}" stroke-width="4"/><circle cx="22" cy="38" r="9" fill="${CREAM}" stroke="${INK}" stroke-width="4"/><path d="M22 38 l4 -5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><rect x="36" y="29" width="15" height="8" rx="2" fill="#2aff6a" stroke="${INK}" stroke-width="3"/><path d="M36 44 H51 M36 49 H51" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></svg>`,
  heli: `<svg viewBox="0 0 64 64"><path d="M6 12 H58" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/><path d="M32 12 V20" stroke="${INK}" stroke-width="4"/><path d="M40 33 L60 28 L60 34 L40 40" fill="#ff8a3d" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><ellipse cx="28" cy="33" rx="17" ry="13" fill="#ff8a3d" stroke="${INK}" stroke-width="4"/><path d="M14 31 A14 11 0 0 1 28 21 V33Z" fill="#bfe8ff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M14 52 H42 M20 46 V52 M36 46 V52" stroke="${INK}" stroke-width="4" stroke-linecap="round"/></svg>`,
  crew: `<svg viewBox="0 0 64 64"><circle cx="32" cy="38" r="18" fill="#f3c9a0" stroke="${INK}" stroke-width="4"/><path d="M13 33 C13 16 51 16 51 33 Z" fill="#3a3f5c" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M13 33 H51" stroke="${INK}" stroke-width="4"/><rect x="18" y="36" width="28" height="7" rx="3.5" fill="${INK}"/><path d="M26 49 q6 4 12 0" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/></svg>`,
  fire: `<svg viewBox="0 0 64 64"><path d="M32 6 C40 18 50 24 48 40 C47 52 39 58 32 58 C24 58 16 52 16 41 C16 31 24 28 24 18 C29 22 30 26 30 30 C34 24 34 14 32 6Z" fill="#ff8a3d" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M32 34 C37 40 40 44 38 50 C36 54 28 54 27 49 C26 45 30 42 32 34Z" fill="${GOLD}"/></svg>`,
  food: `<svg viewBox="0 0 64 64"><rect x="10" y="20" width="44" height="26" rx="6" fill="#8b4a2b" stroke="${INK}" stroke-width="4"/><path d="M10 28 H54" stroke="${INK}" stroke-width="3"/><rect x="18" y="12" width="28" height="12" rx="3" fill="#ff5a4e" stroke="${INK}" stroke-width="4"/></svg>`,
  compass: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="25" fill="${CREAM}" stroke="${INK}" stroke-width="4"/><path d="M32 12 L38 32 L32 52 L26 32Z" fill="${GOLD}" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="32" cy="32" r="3.5" fill="${INK}"/></svg>`,
  up: `<svg viewBox="0 0 64 64"><path d="M32 6 L54 30 H41 V56 H23 V30 H10Z" fill="${GOLD}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></svg>`,
  check: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="#5bd16a" stroke="${INK}" stroke-width="4"/><path d="M19 33 L28 42 L46 22" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
const ARROW = `<svg viewBox="0 0 48 56"><path d="M24 54 L4 30 H15 V4 H33 V30 H44Z" fill="${GOLD}" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/></svg>`;

function el(tag, cls, html, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
const _v = new THREE.Vector3(), _c = new THREE.Vector3();

export class Tutorial {
  constructor(game) {
    this.g = game;
    const root = game.hud.root;
    this.card = el('div', 'tut hidden', '<div class="tglyph"></div><div class="tbody"><div class="ttext"></div><div class="tdots"></div></div><div class="tskip"></div>', root);
    this.mark = el('div', 'tutmark hidden', `<div class="tring"></div><div class="tarrow">${ARROW}</div>`, root);
    this.goal = el('div', 'goalcard hidden', '', root);
    this.card.querySelector('.tskip').innerHTML = Input.isTouch ? '✕' : `Skip ${key('Enter', 'sm')}`;
    this.card.querySelector('.tskip').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.skip(); }, { passive: false });
    this.i = 0; this.t = 0; this.okT = 0; this.active = true; this.tip = null; this.tipsShown = new Set(); this.tipCool = 0;
    this.lookAcc = 0; this.walked = 0; this.lastYaw = null; this.lastPitch = 0; this.pulsed = null;
    this.steps = this.makeSteps();
    this._key = '';
  }

  makeSteps() {
    const g = this.g, w = g.world, P = g.player, touch = Input.isTouch;
    const crate = () => w.containers.find(c => c.kind === 'starter');
    const door = () => w.doors[w.hideout.door];
    const crateItems = () => { const c = crate(); if (!c) return []; return [...g.items.values()].filter(it => Math.hypot(it.x - c.x, it.z - c.z) < 4.5 && !it.dropped); };
    const outside = () => { const d = door(), hx = d.x - w.hideout.x, hz = d.z - w.hideout.z, L = Math.hypot(hx, hz) || 1; return { x: d.x + hx / L * 3.5, y: 1.2, z: d.z + hz / L * 3.5 }; };
    return [
      { id: 'look', glyph: () => touch ? drag() : mouse('move'), text: 'Look around', done: () => this.lookAcc > 1.0 },
      { id: 'move', glyph: () => touch ? stick() : wasd(), text: 'Walk', done: () => this.walked > 2.5 },
      { id: 'crate', glyph: () => hold(touch ? tbtn('E') : key('E')), text: 'Search the crate', btn: '.t-int', target: () => { const c = crate(); return c && { x: c.x, y: c.y + 0.5, z: c.z }; }, done: () => { const c = crate(); return !c || c.searched || g.leftHideout; } },
      { id: 'grab', glyph: () => touch ? tbtn('E') : key('E'), text: 'Grab the loot', btn: '.t-int', target: () => { const its = crateItems(); if (!its.length) return null; its.sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z)); return { x: its[0].x, y: its[0].y + 0.3, z: its[0].z }; }, done: () => !crateItems().length || g.leftHideout || this.t > 25 },
      { id: 'door', glyph: () => touch ? tbtn('E') : key('E'), text: 'Open the door', btn: '.t-int', target: () => { const d = door(); return { x: d.x, y: 1.3, z: d.z }; }, done: () => door().open || g.leftHideout },
      { id: 'dig', glyph: () => hold(touch ? tbtn('⛏') : mouse('L')), text: 'Dig!', btn: '.t-use', target: outside, done: () => g.stats.dug > 10 || g.leftHideout, onShow: () => { P.sel = 0; } },
      { id: 'out', glyph: () => touch ? `${tbtn('⛏')}<span class="plus">+</span>${stick()}` : `${mouse('L')}<span class="plus">+</span>${key('W')}`, text: 'Tunnel out', btn: '.t-use', target: () => { const o = outside(), d = door(), hx = d.x - w.hideout.x, hz = d.z - w.hideout.z, L = Math.hypot(hx, hz) || 1; return { x: o.x + hx / L * 4, y: 1.4, z: o.z + hz / L * 4 }; }, done: () => g.leftHideout },
      { id: 'up', glyph: () => `${PIC.up}${touch ? tbtn('⛏') : mouse('L')}`, text: 'Dig up to the surface', btn: '.t-use', done: () => (g.env && g.env.exposure > 0.7) || this.t > 30 },
      { id: 'compass', glyph: () => touch ? tbtn('🧭') : key('C'), text: 'Open the compass', btn: '.t-comp', done: () => P.compassUp },
      { id: 'needle', glyph: () => PIC.compass, text: 'Follow the gold needle', done: () => this.t > 4.5 },
      { id: 'goal', glyph: () => `${PIC.clue}<b class="x3">×3</b>`, text: 'Find the clue notes', hl: '.objectives', done: () => g.team.clues.some(Boolean) || this.t > 7 },
    ];
  }

  // big "what is the goal" picture card at the start
  showGoal() {
    if (!this.active) return; // skipped before it appeared
    this.goal.innerHTML = `<div class="gt out">ESCAPE THE VILLAGE!</div>
      <div class="gs">
        <div class="gi"><div class="ic">${PIC.clue}</div><span class="out-s">Find clues</span></div><div class="ga">${ARROW}</div>
        <div class="gi"><div class="ic">${PIC.radio}</div><span class="out-s">Fix the radio</span></div><div class="ga">${ARROW}</div>
        <div class="gi"><div class="ic">${PIC.heli}</div><span class="out-s">Fly away</span></div>
      </div>
      <div class="gc out-s"><span class="ic sm">${PIC.crew}</span> Free your crew on the way</div>
      <div class="gplay">Click to play</div>`;
    this.goal.classList.remove('hidden', 'leave'); void this.goal.offsetWidth; this.goal.classList.add('show');
    this.goalOn = true; this.goalT = 0; document.body.classList.add('goal-on');
  }
  hideGoal() {
    if (!this.goalOn) return; this.goalOn = false; document.body.classList.remove('goal-on');
    this.goal.classList.add('leave'); setTimeout(() => this.goal.classList.add('hidden'), 450);
  }

  skip() { if (!this.active) return; this.skipped = true; this.finish(false); }
  finish(cheer = true) {
    this.active = false; this.tip = null; this.setPulse(null); this.mark.classList.add('hidden'); this.hideGoal();
    if (!Profile.data.tutorialDone) { Profile.data.tutorialDone = true; Profile.save(); }
    if (cheer) { this.render({ id: 'done', glyph: () => PIC.check, text: "You're ready!" }, 'ok'); this.okT = 2.6; this.tipCool = 20; Audio.play('achieve'); }
    else this.card.classList.add('hidden');
  }

  setPulse(sel) {
    if (this.pulsed === sel) return;
    document.querySelectorAll('.tut-pulse').forEach(e => e.classList.remove('tut-pulse'));
    this.pulsed = sel;
    if (sel) document.querySelectorAll(sel).forEach(e => e.classList.add('tut-pulse'));
  }

  render(step, cls = '') {
    const k = step.id + '|' + cls + '|' + this.i;
    if (k === this._key) return; this._key = k;
    this.card.className = 'tut ' + cls + (step.tip ? ' tip' : '');
    this.card.querySelector('.tglyph').innerHTML = cls === 'ok' ? PIC.check : step.glyph();
    this.card.querySelector('.ttext').textContent = step.text;
    const n = this.steps.length;
    this.card.querySelector('.tdots').innerHTML = step.tip || !this.active ? '' : Array.from({ length: n }, (_, j) => `<i class="${j < this.i ? 'd' : j === this.i ? 'c' : ''}"></i>`).join('');
    this.card.querySelector('.tskip').style.display = this.active && !step.tip ? '' : 'none';
  }

  // contextual tips: only while learning, each once
  pickTip() {
    const g = this.g, P = g.player, w = g.world;
    if (!this.tipsShown.has('cold') && P.warmth < 50 && !g.env.stoveRoom && g.env.fireWarm < 1) {
      let best = null, bd = 90;
      for (const f of w.fires) if (f.lit) { const d = Math.hypot(f.x - P.pos.x, f.z - P.pos.z); if (d < bd) { bd = d; best = f; } }
      const w0 = P.warmth;
      return { id: 'cold', tip: true, glyph: () => PIC.fire, text: best ? 'Cold! Warm up by the fire' : 'Cold! Find a fire', hl: '.bars .barrow:nth-child(3) .bicon', target: best ? () => ({ x: best.x, y: best.y + 1.2, z: best.z }) : null, done: () => P.warmth > w0 + 8 || g.env.fireWarm > 1 || g.env.stoveRoom };
    }
    const food = P.slots.findIndex(s => s && ['food', 'drink'].includes(ITEMS[s.id].kind));
    if (!this.tipsShown.has('eat') && P.hunger < 45 && food >= 0) {
      const h0 = P.hunger;
      return { id: 'eat', tip: true, glyph: () => Input.isTouch ? `${tbtn(food + 2)}<span class="plus">+</span>${tbtn('⛏')}` : `${key(food + 2)}<span class="plus">+</span>${mouse('L')}`, text: 'Hungry? Eat something', hl: `.hotbar .slot:nth-child(${food + 2})`, done: () => P.hunger > h0 + 5 };
    }
    return null;
  }

  update(dt) {
    const g = this.g, P = g.player;
    const playing = Input.locked || Input.isTouch;
    if (this.goalOn) { this.goal.classList.toggle('waiting', !playing); if (playing) this.goalT += dt; if (this.goalT > 5 || this.walked > 6) this.hideGoal(); }
    if (g.evacuated || g.over || P.frozen || this.skipped) { this.card.classList.add('hidden'); this.mark.classList.add('hidden'); this.setPulse(null); return; }
    if (this.active && Input.pressed('Enter')) { this.skip(); return; }
    // learning signals
    if (this.lastYaw !== null) this.lookAcc += Math.abs(P.yaw - this.lastYaw) + Math.abs(P.pitch - this.lastPitch);
    this.lastYaw = P.yaw; this.lastPitch = P.pitch;
    if (P.moving) this.walked += P.speed * dt;
    this.t += dt; this.tipCool -= dt;
    // a finished step shows its tick for a moment
    if (this.okT > 0) { this.okT -= dt; this.mark.classList.add('hidden'); if (this.okT > 0) return; this._key = ''; }
    // short tips (cold, hungry) interrupt the lesson, and keep coming for the rest of the first case
    if (!this.tip && this.tipCool <= 0 && (this.i >= 3 || !this.active) && playing) { const tp = this.pickTip(); if (tp) { this.tip = tp; this.tipsShown.add(tp.id); this.tipT = 0; Audio.play('beep'); } }
    if (this.tip) {
      this.tipT += dt;
      if (this.tip.done() || this.tipT > 14) { this.tip = null; this.tipCool = 6; this.okT = 0.9; this.render({ id: 'tipok', glyph: () => PIC.check, text: 'Nice!' }, 'ok'); this.setPulse(null); Audio.play('pickup'); return; }
      this.show(this.tip); return;
    }
    if (!this.active) { this.card.classList.add('hidden'); this.mark.classList.add('hidden'); this.setPulse(null); return; }
    const st = this.steps[this.i];
    if (!st) { this.finish(true); return; }
    if (this.t < 0.05 && st.done()) { this.next(false); return; } // already done (e.g. joined a friend's case): skip quietly
    if (this.t > 0.05 && st.done()) { this.next(true); return; }
    if (!st._shown) { st._shown = true; st.onShow && st.onShow(); }
    this.show(st);
  }
  next(tick) {
    this.i++; this.t = 0;
    if (tick) { this.okT = 0.8; this.render({ id: 'ok', glyph: () => PIC.check, text: 'Nice!' }, 'ok'); this.setPulse(null); Audio.play('pickup'); }
  }
  show(st) {
    this.render(st);
    this.setPulse(st.hl || (Input.isTouch && st.btn) || null);
    const tgt = st.target && st.target();
    if (tgt) this.placeMark(tgt); else this.mark.classList.add('hidden');
  }

  // bouncing arrow over the target; pinned to the screen edge, pointing the way, when it's off screen
  placeMark(t) {
    const cam = this.g.camera, W = innerWidth, H = innerHeight;
    _c.set(t.x, t.y, t.z).applyMatrix4(cam.matrixWorldInverse);
    _v.set(t.x, t.y, t.z).project(cam);
    let nx = _v.x, ny = _v.y;
    const behind = _c.z > -0.05;
    if (behind) { nx = -nx; ny = -ny; if (Math.abs(nx) + Math.abs(ny) < 0.05) ny = -1; }
    const on = !behind && Math.abs(nx) < 0.88 && Math.abs(ny) < 0.8;
    this.mark.classList.remove('hidden');
    this.mark.classList.toggle('edge', !on);
    if (!on) { const s = 1 / Math.max(Math.abs(nx) / 0.86, Math.abs(ny) / 0.72, 1e-3); nx *= s; ny *= s; }
    const x = (nx * 0.5 + 0.5) * W, y = (-ny * 0.5 + 0.5) * H;
    const ang = on ? 0 : Math.atan2(-ny, nx) * 180 / Math.PI - 90;
    this.mark.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    this.mark.querySelector('.tarrow').style.transform = `rotate(${ang.toFixed(0)}deg)`;
  }
  dispose() { this.card.remove(); this.mark.remove(); this.goal.remove(); this.setPulse(null); document.body.classList.remove('goal-on'); }
}
