// Fully procedural WebAudio: wind, footsteps, digging, fire, voices (gibberish), helicopter, radio, music.
import { clamp } from './util.js';

class AudioEngine {
  constructor() {
    this.ctx = null; this.ok = false; this.muted = false;
    this.vol = { master: 0.8, music: 0.5, sfx: 0.9 };
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
    this.musicMode = 'calm'; this.musicOn = true;
    this._duck = 1;
  }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master);
    this.sfx = c.createGain(); this.sfx.connect(comp);
    this.music = c.createGain(); this.music.connect(comp);
    this.amb = c.createGain(); this.amb.connect(comp);
    // noise buffers
    const len = c.sampleRate * 2;
    this.white = c.createBuffer(1, len, c.sampleRate);
    const w = this.white.getChannelData(0); for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    this.brown = c.createBuffer(1, len, c.sampleRate);
    const b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    // reverb (short room) for voices/music
    this.verb = c.createConvolver(); const ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
    this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.22; this.verb.connect(vg); vg.connect(comp);
    this._loops();
    this.ok = true;
    this.applyVolumes();
    this._musicT = c.currentTime + 0.5; this._step = 0;
  }
  resume() { if (!this.ctx) this.init(); if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) this.ctx.resume(); } // iOS: 'interrupted' after calls/backgrounding
  setVolumes(v) { Object.assign(this.vol, v); this.applyVolumes(); }
  setMuted(m) { this.muted = m; this.applyVolumes(); }
  duck(on) { this._duck = on ? 0 : 1; this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master * this._duck, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * 0.55, t, 0.1);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.amb.gain.setTargetAtTime(this.vol.sfx * 0.9, t, 0.05);
  }
  // ---------- persistent loops ----------
  _noiseSrc(buf = this.white) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; }
  _loops() {
    const c = this.ctx;
    // wind: brown noise -> bandpass with slow sweep
    this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 500; this.windF.Q.value = 0.7;
    this.windG = c.createGain(); this.windG.gain.value = 0;
    this._noiseSrc(this.brown).connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.amb);
    this.howlF = c.createBiquadFilter(); this.howlF.type = 'bandpass'; this.howlF.frequency.value = 900; this.howlF.Q.value = 9;
    this.howlG = c.createGain(); this.howlG.gain.value = 0;
    this._noiseSrc().connect(this.howlF); this.howlF.connect(this.howlG); this.howlG.connect(this.amb);
    // fire crackle bed
    this.fireF = c.createBiquadFilter(); this.fireF.type = 'lowpass'; this.fireF.frequency.value = 700;
    this.fireG = c.createGain(); this.fireG.gain.value = 0;
    this._noiseSrc(this.brown).connect(this.fireF); this.fireF.connect(this.fireG); this.fireG.connect(this.amb);
    // helicopter: noise chopped by LFO
    this.heliF = c.createBiquadFilter(); this.heliF.type = 'lowpass'; this.heliF.frequency.value = 380;
    this.heliChop = c.createGain(); this.heliChop.gain.value = 0.5;
    const lfo = c.createOscillator(); lfo.frequency.value = 11; const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(this.heliChop.gain); lfo.start();
    this.heliG = c.createGain(); this.heliG.gain.value = 0;
    this._noiseSrc(this.brown).connect(this.heliF); this.heliF.connect(this.heliChop); this.heliChop.connect(this.heliG); this.heliG.connect(this.amb);
    // radio static
    this.staticF = c.createBiquadFilter(); this.staticF.type = 'bandpass'; this.staticF.frequency.value = 2400; this.staticF.Q.value = 0.6;
    this.staticG = c.createGain(); this.staticG.gain.value = 0;
    this._noiseSrc().connect(this.staticF); this.staticF.connect(this.staticG); this.staticG.connect(this.sfx);
    this.toneO = c.createOscillator(); this.toneO.type = 'sine'; this.toneO.frequency.value = 880; this.toneG = c.createGain(); this.toneG.gain.value = 0;
    this.toneO.connect(this.toneG); this.toneG.connect(this.sfx); this.toneO.start();
    // blowtorch hiss
    this.torchF = c.createBiquadFilter(); this.torchF.type = 'highpass'; this.torchF.frequency.value = 1200;
    this.torchG = c.createGain(); this.torchG.gain.value = 0;
    this._noiseSrc().connect(this.torchF); this.torchF.connect(this.torchG); this.torchG.connect(this.sfx);
  }
  // per-frame ambient params
  ambience(dt, p) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const wind = clamp(p.wind, 0, 1), ind = clamp(p.indoor, 0, 1);
    this.windG.gain.setTargetAtTime((0.05 + wind * 0.5) * (1 - ind * 0.75), t, 0.3);
    this.windF.frequency.setTargetAtTime(300 + wind * 500 + Math.sin(t * 0.37) * 120 + Math.sin(t * 1.3) * 60, t, 0.2);
    this.howlG.gain.setTargetAtTime(wind * wind * 0.05 * (1 - ind * 0.9) * (0.6 + 0.4 * Math.sin(t * 0.21)), t, 0.4);
    this.howlF.frequency.setTargetAtTime(700 + Math.sin(t * 0.5) * 300 + wind * 300, t, 0.3);
    this.fireG.gain.setTargetAtTime(clamp(p.fire, 0, 1) * 0.35, t, 0.2);
    if (p.fire > 0.02 && Math.random() < dt * 9 * p.fire) this._pop(p.fire);
    this.heliG.gain.setTargetAtTime(clamp(p.heli, 0, 1) * 0.9, t, 0.2);
    this.staticG.gain.setTargetAtTime(clamp(p.static || 0, 0, 1) * 0.12, t, 0.05);
    this.toneG.gain.setTargetAtTime(clamp(p.tone || 0, 0, 1) * 0.05, t, 0.05);
    this.torchG.gain.setTargetAtTime(p.torch ? 0.12 : 0, t, 0.05);
    this._musicTick();
  }
  _pop(v) {
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.white; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 3000; f.Q.value = 2;
    const g = c.createGain(); g.gain.setValueAtTime(0.25 * v * Math.random(), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    s.connect(f); f.connect(g); g.connect(this.amb); s.start(t, Math.random() * 1.5, 0.05);
  }
  setListener(x, y, z, yaw) { const L = this.listener; L.x = x; L.y = y; L.z = z; L.yaw = yaw; }
  _spatial(pos, range = 30) {
    if (!pos) return { g: 1, pan: 0 };
    const L = this.listener, dx = pos.x - L.x, dz = pos.z - L.z, dy = (pos.y || 0) - L.y;
    const d = Math.hypot(dx, dy, dz);
    const g = clamp(1 - d / range, 0, 1); const gg = g * g;
    // listener right vector for yaw: forward = (-sin, -cos)
    const rx = Math.cos(L.yaw), rz = -Math.sin(L.yaw);
    const pan = d > 0.01 ? clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8 : 0;
    return { g: gg, pan };
  }
  _out(pos, range, bus = this.sfx) {
    const sp = this._spatial(pos, range);
    if (sp.g < 0.003) return null;
    const g = this.ctx.createGain(); g.gain.value = sp.g;
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) { p.pan.value = sp.pan; g.connect(p); p.connect(bus); } else g.connect(bus);
    return g;
  }
  _noiseHit(out, { t = 0, dur = 0.1, type = 'lowpass', f0 = 1000, f1 = null, q = 1, vol = 0.4, buf = null, attack = 0.002 }) {
    const c = this.ctx, now = c.currentTime + t;
    const s = c.createBufferSource(); s.buffer = buf || this.white;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, now); if (f1) f.frequency.exponentialRampToValueAtTime(f1, now + dur); f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(vol, now + attack); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(now, Math.random() * 1.5, dur + 0.05);
  }
  _tone(out, { t = 0, f = 440, f1 = null, dur = 0.15, type = 'sine', vol = 0.3, attack = 0.005 }) {
    const c = this.ctx, now = c.currentTime + t;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, now); if (f1) o.frequency.exponentialRampToValueAtTime(f1, now + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(vol, now + attack); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g); g.connect(out); o.start(now); o.stop(now + dur + 0.05);
  }
  // ---------- one-shots ----------
  play(name, pos = null, opt = {}) {
    if (!this.ok || this.muted) return;
    const out = this._out(pos, opt.range || 32); if (!out) return;
    const r = Math.random();
    switch (name) {
      case 'step': this._noiseHit(out, { dur: 0.09, type: 'bandpass', f0: 1400 + r * 900, q: 1.3, vol: 0.18 * (opt.vol || 1) }); this._noiseHit(out, { t: 0.02, dur: 0.06, type: 'lowpass', f0: 500, vol: 0.12 * (opt.vol || 1), buf: this.brown }); break;
      case 'stepwood': this._tone(out, { f: 140 + r * 30, dur: 0.07, type: 'triangle', vol: 0.12 }); this._noiseHit(out, { dur: 0.05, f0: 900, vol: 0.06 }); break;
      case 'dig':
        this._noiseHit(out, { dur: 0.18, type: 'bandpass', f0: 900 + r * 400, f1: 300, q: 0.9, vol: 0.55 });
        this._noiseHit(out, { t: 0.03, dur: 0.22, type: 'lowpass', f0: 380, vol: 0.45, buf: this.brown });
        this._tone(out, { t: 0.01, f: 95 + r * 20, f1: 55, dur: 0.12, vol: 0.25 }); break;
      case 'pack': this._noiseHit(out, { dur: 0.14, type: 'lowpass', f0: 600, f1: 200, vol: 0.5, buf: this.brown }); this._tone(out, { f: 120, f1: 70, dur: 0.1, vol: 0.2 }); break;
      case 'clang': this._tone(out, { f: 780, dur: 0.4, type: 'triangle', vol: 0.18 }); this._tone(out, { f: 1170, dur: 0.3, vol: 0.1 }); this._noiseHit(out, { dur: 0.05, f0: 3000, type: 'highpass', vol: 0.2 }); break;
      case 'pickup': this._tone(out, { f: 520, f1: 1040, dur: 0.12, type: 'triangle', vol: 0.25 }); this._tone(out, { t: 0.07, f: 1040, f1: 1560, dur: 0.12, vol: 0.18 }); break;
      case 'loot': [0, 1, 2].forEach(i => this._tone(out, { t: i * 0.06, f: 660 * Math.pow(1.26, i), dur: 0.14, type: 'triangle', vol: 0.2 })); break;
      case 'rare': [0, 1, 2, 3, 4].forEach(i => this._tone(out, { t: i * 0.07, f: 523 * Math.pow(1.19, i), dur: 0.25, type: 'triangle', vol: 0.2 })); this._noiseHit(out, { t: 0.3, dur: 0.6, type: 'highpass', f0: 6000, vol: 0.06 }); break;
      case 'eat': for (let i = 0; i < 4; i++) this._noiseHit(out, { t: i * 0.13, dur: 0.07, type: 'bandpass', f0: 2200 + Math.random() * 1500, q: 2, vol: 0.3 }); break;
      case 'drink': for (let i = 0; i < 3; i++) this._tone(out, { t: i * 0.18, f: 320 - i * 30, f1: 180, dur: 0.12, vol: 0.25 }); break;
      case 'search': this._noiseHit(out, { dur: 0.12, type: 'bandpass', f0: 700 + r * 900, q: 1.5, vol: 0.25, buf: this.brown }); break;
      case 'door': this._tone(out, { f: 180, f1: 120, dur: 0.35, type: 'sawtooth', vol: 0.05 }); this._noiseHit(out, { t: 0.3, dur: 0.12, f0: 300, vol: 0.3, buf: this.brown }); break;
      case 'whoosh': this._noiseHit(out, { dur: 0.6, type: 'bandpass', f0: 300, f1: 1400, q: 0.8, vol: 0.4, attack: 0.15 }); break;
      case 'ignite': this._noiseHit(out, { dur: 0.25, type: 'highpass', f0: 2500, vol: 0.25 }); this._noiseHit(out, { t: 0.05, dur: 0.8, type: 'lowpass', f0: 400, f1: 1200, vol: 0.4, buf: this.brown, attack: 0.2 }); break;
      case 'match': this._noiseHit(out, { dur: 0.15, type: 'bandpass', f0: 3500, q: 1.2, vol: 0.3 }); this._noiseHit(out, { t: 0.12, dur: 0.4, type: 'lowpass', f0: 900, vol: 0.2, attack: 0.05 }); break;
      case 'fizzle': this._noiseHit(out, { dur: 0.5, type: 'highpass', f0: 3000, f1: 6000, vol: 0.12 }); break;
      case 'freeze': this._tone(out, { f: 1800, f1: 300, dur: 0.9, type: 'triangle', vol: 0.15 }); for (let i = 0; i < 6; i++) this._noiseHit(out, { t: i * 0.08, dur: 0.05, type: 'highpass', f0: 5000, vol: 0.2 }); break;
      case 'thaw': this._noiseHit(out, { dur: 0.8, type: 'highpass', f0: 2000, vol: 0.15, attack: 0.2 }); [0, 1, 2].forEach(i => this._tone(out, { t: 0.4 + i * 0.08, f: 440 * Math.pow(1.33, i), dur: 0.2, type: 'triangle', vol: 0.15 })); break;
      case 'hurt': this._tone(out, { f: 300, f1: 150, dur: 0.2, type: 'square', vol: 0.06 }); break;
      case 'click': this._tone(out, { f: 900, f1: 600, dur: 0.04, type: 'square', vol: 0.06 }); break;
      case 'select': this._tone(out, { f: 600, f1: 750, dur: 0.06, type: 'triangle', vol: 0.12 }); break;
      case 'error': this._tone(out, { f: 220, dur: 0.12, type: 'square', vol: 0.07 }); this._tone(out, { t: 0.13, f: 180, dur: 0.15, type: 'square', vol: 0.07 }); break;
      case 'coin': this._tone(out, { f: 988, dur: 0.08, type: 'square', vol: 0.06 }); this._tone(out, { t: 0.08, f: 1318, dur: 0.25, type: 'square', vol: 0.06 }); break;
      case 'achieve': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this._tone(out, { t: i * 0.09, f, dur: 0.22, type: 'triangle', vol: 0.18 })); break;
      case 'levelup': [392, 523, 659, 784, 1046].forEach((f, i) => this._tone(out, { t: i * 0.1, f, dur: 0.3, type: 'square', vol: 0.05 })); break;
      case 'objective': [659, 880, 1318].forEach((f, i) => this._tone(out, { t: i * 0.11, f, dur: 0.35, type: 'triangle', vol: 0.18 })); break;
      case 'warning': for (let i = 0; i < 3; i++) { this._tone(out, { t: i * 0.5, f: 330, dur: 0.38, type: 'sawtooth', vol: 0.06 }); this._tone(out, { t: i * 0.5, f: 247, dur: 0.38, type: 'sawtooth', vol: 0.05 }); } break;
      case 'beep': this._tone(out, { f: 1200, dur: 0.07, type: 'square', vol: 0.05 }); break;
      case 'radio': this._noiseHit(out, { dur: 0.4, type: 'bandpass', f0: 2000, q: 0.5, vol: 0.2 }); this._tone(out, { t: 0.3, f: 880, dur: 0.1, vol: 0.12 }); this._tone(out, { t: 0.45, f: 1320, dur: 0.15, vol: 0.12 }); break;
      case 'flare': this._noiseHit(out, { dur: 1.2, type: 'bandpass', f0: 800, f1: 3000, vol: 0.4, attack: 0.05 }); this._tone(out, { f: 200, f1: 900, dur: 0.6, type: 'sawtooth', vol: 0.05 }); break;
      case 'squeak': this._tone(out, { f: 900, f1: 1400, dur: 0.15, type: 'triangle', vol: 0.2 }); this._tone(out, { t: 0.12, f: 1400, f1: 800, dur: 0.15, type: 'triangle', vol: 0.15 }); break;
      case 'jump': this._noiseHit(out, { dur: 0.08, type: 'bandpass', f0: 1200, vol: 0.12 }); break;
      case 'land': this._noiseHit(out, { dur: 0.15, type: 'lowpass', f0: 500, vol: 0.4, buf: this.brown }); break;
      case 'thud': this._tone(out, { f: 90, f1: 40, dur: 0.25, vol: 0.4 }); this._noiseHit(out, { dur: 0.2, type: 'lowpass', f0: 300, vol: 0.4, buf: this.brown }); break;
      case 'cheer': for (let i = 0; i < 5; i++) this._tone(out, { t: i * 0.05, f: 500 + Math.random() * 500, f1: 900 + Math.random() * 600, dur: 0.25, type: 'triangle', vol: 0.07 }); break;
      case 'horn': this._tone(out, { f: 233, dur: 1.2, type: 'sawtooth', vol: 0.08, attack: 0.05 }); this._tone(out, { f: 294, dur: 1.2, type: 'sawtooth', vol: 0.06, attack: 0.05 }); break;
      case 'snowfall': this._noiseHit(out, { dur: 0.7, type: 'lowpass', f0: 900, f1: 200, vol: 0.5, buf: this.brown, attack: 0.03 }); break;
    }
  }
  // gibberish voice (each crook has a pitch + timbre)
  voice(text, pitch = 1, pos = null, opt = {}) {
    if (!this.ok || this.muted) return;
    const out = this._out(pos, 26); if (!out) return;
    const c = this.ctx; const now = c.currentTime;
    const n = clamp(Math.round(text.replace(/[^a-z]/gi, '').length / 2.6), 2, 14);
    const vowels = [[730, 1090], [270, 2290], [300, 870], [530, 1840], [640, 1190]];
    const base = 150 * pitch;
    const vg = c.createGain(); vg.gain.value = 0.9; vg.connect(out); vg.connect(this.verb);
    let t = now + 0.02;
    for (let i = 0; i < n; i++) {
      const v = vowels[(text.charCodeAt(i * 2 % text.length) + i) % vowels.length];
      const dur = 0.07 + Math.random() * 0.05;
      const o = c.createOscillator(); o.type = opt.type || 'sawtooth';
      const f0 = base * (1 + (Math.random() - 0.5) * 0.35) * (i === n - 1 && text.endsWith('?') ? 1.3 : 1);
      o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (0.9 + Math.random() * 0.25), t + dur);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      for (const [fi, F] of v.entries()) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = F * (0.9 + pitch * 0.15); bp.Q.value = 6; const fg = c.createGain(); fg.gain.value = fi === 0 ? 1.4 : 0.8; o.connect(bp); bp.connect(fg); fg.connect(g); }
      g.connect(vg);
      o.start(t); o.stop(t + dur + 0.02);
      t += dur + 0.02 + Math.random() * 0.03;
    }
  }
  // ---------- procedural music ----------
  setMusic(mode) { this.musicMode = mode; }
  _musicTick() {
    const c = this.ctx; if (!this.musicOn) return;
    const mode = this.musicMode;
    const bpm = mode === 'action' ? 118 : mode === 'storm' ? 92 : mode === 'menu' ? 96 : 84;
    const spb = 60 / bpm / 2; // eighth notes
    while (this._musicT < c.currentTime + 0.25) {
      this._playStep(this._step, this._musicT, mode, spb);
      this._musicT += spb; this._step++;
    }
  }
  _playStep(s, t, mode, spb) {
    const c = this.ctx;
    const minor = mode === 'storm' || mode === 'action';
    const prog = minor ? [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]] : [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
    const bar = Math.floor(s / 16) % 4, ch = prog[bar], beat = s % 16;
    const midi = m => 440 * Math.pow(2, (m - 69) / 12);
    const note = (m, dur, type, vol, dest = this.music, att = 0.01) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = midi(m);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
      return g;
    };
    if (mode === 'silent') return;
    // pad on bar start
    if (beat === 0) for (const m of ch) { const g = note(m - 12, spb * 16, 'triangle', 0.035, this.music, 0.5); g.connect(this.verb); }
    // bass
    if (beat % 8 === 0 || (mode === 'action' && beat % 4 === 0)) note(ch[0] - 24, spb * 3, 'sine', 0.16);
    // pluck melody: pentatonic random walk, deterministic-ish
    const scale = minor ? [57, 60, 62, 64, 67, 69, 72] : [60, 62, 64, 67, 69, 72, 74];
    const r = Math.sin(s * 12.9898 + bar * 78.233) * 43758.5453; const fr = r - Math.floor(r);
    const density = mode === 'action' ? 0.75 : mode === 'calm' ? 0.38 : mode === 'menu' ? 0.5 : 0.3;
    if (fr < density && beat % 2 === 0) {
      const m = scale[Math.floor(fr / density * scale.length) % scale.length] + (mode === 'menu' ? 12 : 12);
      const g = note(m, spb * 2.5, mode === 'action' ? 'square' : 'sine', mode === 'action' ? 0.03 : 0.07); g.connect(this.verb);
    }
    // soft percussion
    if (mode === 'action' || mode === 'menu') {
      if (beat % 4 === 0) { const s2 = c.createBufferSource(); s2.buffer = this.brown; const g = c.createGain(); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s2.connect(g); g.connect(this.music); s2.start(t, 0, 0.2); }
      if (beat % 4 === 2) { const s2 = c.createBufferSource(); s2.buffer = this.white; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = c.createGain(); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s2.connect(f); f.connect(g); g.connect(this.music); s2.start(t, Math.random(), 0.06); }
    }
    // sleigh-bell shimmer in calm mode
    if (mode === 'calm' && beat === 12 && bar % 2 === 1) { const s2 = c.createBufferSource(); s2.buffer = this.white; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 8000; f.Q.value = 3; const g = c.createGain(); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); s2.connect(f); f.connect(g); g.connect(this.music); s2.start(t, Math.random(), 0.7); }
  }
}

export const Audio = new AudioEngine();
