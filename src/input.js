// Unified input: keyboard + mouse (pointer lock) + touch controls (virtual joystick / buttons).
import { SDK } from './sdk.js';
export const Input = {
  keys: new Set(), edge: new Set(), up: new Set(),
  mouse: [false, false, false], mEdge: [false, false, false], mUp: [false, false, false],
  dx: 0, dy: 0, wheel: 0,
  locked: false, canvas: null, isTouch: false, enabled: false,
  // fallback when the browser/frame refuses pointer lock: look by moving the mouse, turn at the screen edges
  fake: false, everLocked: false, mx: null, my: null, _lt: 0,
  joy: { x: 0, y: 0, active: false }, touchLookId: null,
  onLockChange: null, onKey: null,

  init(canvas) {
    this.canvas = canvas;
    // CrazyGames' own device detection wins (a touch-screen laptop is still a desktop); otherwise sniff
    const dev = SDK.deviceType;
    this.isTouch = dev ? dev !== 'desktop' : (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
    const block = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backquote']);
    addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (block.has(e.code) || (e.ctrlKey && e.code === 'KeyW')) e.preventDefault();
      if (this.fake && this.locked && e.code === 'Escape') { this.setFakeLock(false); return; }
      if (!this.keys.has(e.code)) this.edge.add(e.code);
      this.keys.add(e.code);
      this.onKey && this.onKey(e.code, e);
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); this.up.add(e.code); });
    addEventListener('blur', () => { this.keys.clear(); this.mouse = [false, false, false]; });
    canvas.addEventListener('mousedown', e => {
      if (this.enabled && !this.locked && !this.isTouch) { this.lock(); return; }
      this.mouse[e.button] = true; this.mEdge[e.button] = true;
    });
    addEventListener('mouseup', e => { if (this.mouse[e.button]) this.mUp[e.button] = true; this.mouse[e.button] = false; });
    addEventListener('mousemove', e => { this.mx = e.clientX; this.my = e.clientY; if (this.locked) { this.dx += e.movementX; this.dy += e.movementY; } });
    document.addEventListener('mouseout', e => { if (!e.relatedTarget) this.mx = this.my = null; });
    addEventListener('wheel', e => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockerror', () => { if (!this.everLocked && !this.isTouch) this.setFakeLock(true); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.everLocked = true;
      if (!this.locked) { this.keys.clear(); this.mouse = [false, false, false]; }
      this.onLockChange && this.onLockChange(this.locked);
    });
    if (this.isTouch) { this.buildTouch(); document.body.classList.add('is-touch'); }
  },
  lock() {
    if (this.isTouch) return;
    if (this.fake) { this.setFakeLock(true); return; }
    const fail = () => { if (!this.everLocked) this.setFakeLock(true); };
    if (!this.canvas.requestPointerLock) { fail(); return; }
    try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(fail); } catch (e) { fail(); }
  },
  unlock() { if (this.fake) { this.setFakeLock(false); return; } if (document.pointerLockElement) document.exitPointerLock(); },
  setFakeLock(on) {
    this.fake = true;
    if (this.locked === on) return;
    this.locked = on; document.body.classList.toggle('fakelock', on);
    if (!on) { this.keys.clear(); this.mouse = [false, false, false]; }
    this.onLockChange && this.onLockChange(on);
  },
  down(code) { return this.keys.has(code); },
  pressed(code) { return this.edge.has(code); },
  released(code) { return this.up.has(code); },
  mDown(b) { return this.mouse[b]; },
  mPressed(b) { return this.mEdge[b]; },
  consumeLook() {
    const now = performance.now(), dt = Math.min(0.05, (now - this._lt) / 1000); this._lt = now;
    if (this.fake && this.locked && this.mx !== null) {
      const ez = Math.max(36, innerWidth * 0.08), ey = Math.max(30, innerHeight * 0.08);
      if (this.mx < ez) this.dx -= 700 * dt * (1 - this.mx / ez); else if (this.mx > innerWidth - ez) this.dx += 700 * dt * (1 - (innerWidth - this.mx) / ez);
      if (this.my < ey) this.dy -= 350 * dt * (1 - this.my / ey); else if (this.my > innerHeight - ey) this.dy += 350 * dt * (1 - (innerHeight - this.my) / ey);
    }
    const r = [this.dx, this.dy]; this.dx = 0; this.dy = 0; return r;
  },
  moveAxis() {
    let x = 0, y = 0;
    if (this.down('KeyW') || this.down('ArrowUp') || this.down('KeyZ')) y += 1;
    if (this.down('KeyS') || this.down('ArrowDown')) y -= 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) x -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) x += 1;
    if (this.joy.active) { x += this.joy.x; y += this.joy.y; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y };
  },
  endFrame() { this.edge.clear(); this.up.clear(); this.mEdge = [false, false, false]; this.mUp = [false, false, false]; this.wheel = 0; },

  // ---------------- touch ----------------
  buildTouch() {
    const root = document.createElement('div'); root.id = 'touch'; root.className = 'touch hidden';
    root.innerHTML = `
      <div class="joy" id="joy"><div class="joy-knob" id="joyKnob"></div></div>
      <div class="tbtn t-use" data-m="0">⛏</div>
      <div class="tbtn t-pack" data-m="2">❄</div>
      <div class="tbtn t-jump" data-k="Space">⤒</div>
      <div class="tbtn t-int" data-k="KeyE">E</div>
      <div class="tbtn t-run" data-k="ShiftLeft" data-toggle="1">🏃</div>
      <div class="tbtn t-comp" data-k="KeyC">🧭</div>
      <div class="tbtn t-map" data-k="KeyM">🗺</div>
      <div class="tbtn t-light" data-k="KeyF">🔦</div>
      <div class="tbtn t-pause" data-k="Escape">II</div>`;
    document.body.appendChild(root);
    this.touchRoot = root;
    const joy = root.querySelector('#joy'), knob = root.querySelector('#joyKnob');
    let jid = null, jx = 0, jy = 0;
    joy.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; jid = t.identifier; const r = joy.getBoundingClientRect(); jx = r.left + r.width / 2; jy = r.top + r.height / 2; this.joy.active = true; moveJ(t); }, { passive: false });
    const moveJ = (t) => { let dx = (t.clientX - jx) / 55, dy = (t.clientY - jy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } this.joy.x = dx; this.joy.y = -dy; knob.style.transform = `translate(${dx * 45}px,${dy * 45}px)`; if (l > 0.95) this.keys.add('ShiftLeft'); else if (!this._runToggle) this.keys.delete('ShiftLeft'); };
    addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === jid) moveJ(t);
        else if (t.identifier === this.touchLookId) { this.dx += (t.clientX - this._lx) * 2.2; this.dy += (t.clientY - this._ly) * 2.2; this._lx = t.clientX; this._ly = t.clientY; }
      }
    }, { passive: true });
    const endT = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === jid) { jid = null; this.joy.active = false; this.joy.x = this.joy.y = 0; knob.style.transform = ''; if (!this._runToggle) this.keys.delete('ShiftLeft'); }
        if (t.identifier === this.touchLookId) this.touchLookId = null;
      }
    };
    addEventListener('touchend', endT); addEventListener('touchcancel', endT);
    this.canvas.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) if (this.touchLookId === null && t.clientX > innerWidth * 0.35) { this.touchLookId = t.identifier; this._lx = t.clientX; this._ly = t.clientY; }
    }, { passive: true });
    for (const b of root.querySelectorAll('.tbtn')) {
      const k = b.dataset.k, m = b.dataset.m, tog = b.dataset.toggle;
      b.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation();
        if (tog) { this._runToggle = !this._runToggle; b.classList.toggle('on', this._runToggle); if (this._runToggle) this.keys.add(k); else this.keys.delete(k); return; }
        if (k) { this.keys.add(k); this.edge.add(k); this.onKey && this.onKey(k, {}); }
        if (m != null) { this.mouse[+m] = true; this.mEdge[+m] = true; }
        b.classList.add('on');
        // allow looking while holding action buttons
        const t = e.changedTouches[0]; if (this.touchLookId === null) { this.touchLookId = t.identifier; this._lx = t.clientX; this._ly = t.clientY; }
      }, { passive: false });
      const rel = e => { if (tog) return; e.preventDefault(); if (k) { this.keys.delete(k); this.up.add(k); } if (m != null) { this.mouse[+m] = false; this.mUp[+m] = true; } b.classList.remove('on'); };
      b.addEventListener('touchend', rel, { passive: false }); b.addEventListener('touchcancel', rel, { passive: false });
    }
  },
  showTouch(on) { if (this.touchRoot) this.touchRoot.classList.toggle('hidden', !on); },
};
