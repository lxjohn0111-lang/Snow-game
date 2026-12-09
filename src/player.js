// Local first-person player: movement, camera, survival stats, pockets.
import * as THREE from 'three';
import { moveCharacter, probeGround } from './physics.js';
import { ITEMS } from './items.js';
import { clamp, lerp, smoothstep } from './util.js';
import { Input } from './input.js';
import { Audio } from './audio.js';

export const EYE = 1.32, RADIUS = 0.3, HEIGHT = 1.5;

export class LocalPlayer {
  constructor(game) {
    this.game = game;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.grounded = false; this.wasGrounded = true; this.fallV = 0;
    this.health = 100; this.hunger = 100; this.warmth = 100;
    this.frozen = false; this.frozenT = 0;
    this.slots = [null, null, null]; // pockets (slot 0 in the hotbar is the shovel)
    this.sel = 0; // 0 = shovel, 1.. = pockets
    this.gear = new Set();
    this.bigShovel = false;
    this.buffWarm = 0; this.fireBreath = 0;
    this.stepDist = 0; this.speed = 0; this.moving = false; this.sprinting = false;
    this.digCD = 0; this.useCD = 0; this.packCD = 0;
    this.compassUp = false; this.flashlight = false;
    this.shake = 0; this.inside = null; this.cover = 0; this.fireWarm = 0; this.exposure = 0;
    this.anim = 'idle'; this.animT = 0;
    this.lootBag = []; // valuables carried
    this.camBob = 0; this.landDip = 0; this.stepLag = 0;
  }
  get pocketCount() { return this.slots.length; }
  spawnAt(x, y, z, yaw) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = -0.05; }

  // --------- inventory ---------
  stackMax(id) { return id === 'wood' ? 5 : ITEMS[id] && ['food', 'drink', 'warm', 'med'].includes(ITEMS[id].kind) ? 3 : id === 'fuel' || id === 'flare' ? 2 : 1; }
  canTake(id) {
    const it = ITEMS[id]; if (!it) return false;
    if (['valuable', 'key', 'gear'].includes(it.kind)) return true;
    for (const s of this.slots) if (!s || (s.id === id && s.n < this.stackMax(id))) return true;
    return false;
  }
  // returns 'pocket'|'bag'|'key'|'gear'|false
  give(id, extra = {}) {
    const it = ITEMS[id]; if (!it) return false;
    if (it.kind === 'valuable') { this.lootBag.push(id); return 'bag'; }
    if (it.kind === 'key') return 'key';
    if (it.kind === 'gear') {
      if (id === 'bigshovel') { this.bigShovel = true; this.game.vm.setBigShovel(true); }
      else if (id === 'backpack') { if (!this.gear.has('backpack')) this.slots.push(null); }
      this.gear.add(id); return 'gear';
    }
    const mx = this.stackMax(id);
    for (const s of this.slots) if (s && s.id === id && s.n < mx) { s.n++; return 'pocket'; }
    for (let i = 0; i < this.slots.length; i++) if (!this.slots[i]) { this.slots[i] = { id, n: 1, uses: extra.uses ?? it.uses ?? 0 }; if (this.sel === 0 && !this.game.hasSeenAutoSelect) { } return 'pocket'; }
    return false;
  }
  has(id) { return this.slots.some(s => s && s.id === id); }
  count(id) { return this.slots.reduce((a, s) => a + (s && s.id === id ? s.n : 0), 0); }
  consume(id, n = 1) {
    for (let i = this.slots.length - 1; i >= 0 && n > 0; i--) {
      const s = this.slots[i]; if (!s || s.id !== id) continue;
      const k = Math.min(n, s.n); s.n -= k; n -= k; if (s.n <= 0) this.slots[i] = null;
    }
    return n === 0;
  }
  // use one "charge" of an igniter: matches (3 uses), blowtorch (fuel), flare (1)
  useIgniter() {
    for (const id of ['flare', 'blowtorch', 'matches']) {
      const i = this.slots.findIndex(s => s && s.id === id); if (i < 0) continue;
      const s = this.slots[i];
      if (id === 'flare') { this.consume('flare'); return 'flare'; }
      if (id === 'blowtorch') { if (s.uses >= 5) { s.uses -= 5; return 'blowtorch'; } continue; }
      if (id === 'matches') { s.uses = (s.uses || 3) - 1; if (s.uses <= 0) { s.n--; s.uses = 3; if (s.n <= 0) this.slots[i] = null; } return 'matches'; }
    }
    return null;
  }
  hasIgniter() { return this.slots.some(s => s && (s.id === 'matches' || s.id === 'flare' || (s.id === 'blowtorch' && s.uses >= 5))); }
  get selItem() { return this.sel > 0 ? this.slots[this.sel - 1] : null; }

  // --------- per-frame ---------
  look(dx, dy, sens, invert) {
    const k = 0.0022 * sens;
    this.yaw -= dx * k;
    this.pitch -= dy * k * (invert ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.5, 1.5);
  }
  move(dt, world, opts) {
    const mv = this.frozen ? { x: 0, y: 0 } : Input.moveAxis();
    const sprint = !this.frozen && (Input.down('ShiftLeft') || Input.down('ShiftRight')) && mv.y > 0.1 && this.hunger > 0;
    const boots = 1 + (opts.boots || 0) * 0.05;
    const slow = this.warmth < 15 ? 0.75 : 1;
    const maxSp = (sprint ? 5.7 : 3.7) * boots * slow * (this.game.vmBusy ? 0.85 : 1);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const wx = (fx * mv.y + rx * mv.x) * maxSp, wz = (fz * mv.y + rz * mv.x) * maxSp;
    const acc = this.grounded ? 14 : 3.5;
    const k = 1 - Math.exp(-acc * dt);
    this.vel.x += (wx - this.vel.x) * k; this.vel.z += (wz - this.vel.z) * k;
    // blizzard wind push when exposed
    if (opts.wind && this.exposure > 0.5) { this.vel.x += opts.wind.x * 0.06 * dt * this.exposure; this.vel.z += opts.wind.z * 0.06 * dt * this.exposure; }
    this.vel.y -= 15 * dt;
    if (Input.pressed('Space') && this.grounded && !this.frozen) { this.vel.y = 5.4; this.grounded = false; Audio.play('jump'); }
    const prevY = this.vel.y, y0 = this.pos.y;
    this.grounded = moveCharacter(world, this.pos, this.vel, dt, RADIUS, HEIGHT) || (this.vel.y <= 0 && probeGround(world, this.pos, RADIUS));
    if (this.wasGrounded && prevY < 1 && this.pos.y - y0 > 0.06) this.stepLag -= this.pos.y - y0; // thresholds/porches: glide the camera up
    if (this.grounded && !this.wasGrounded && prevY < -4) { Audio.play('land'); this.landDip = Math.min(1, -prevY / 12); this.game.vm.state.land = this.landDip; }
    this.wasGrounded = this.grounded;
    if (this.grounded && this.vel.y < 0) this.vel.y = 0;
    // walk up knee-high drifts and ledges instead of getting stuck on them
    const want = Math.hypot(wx, wz);
    if (want > 0.5 && this.grounded && !this.frozen && !(this.sel === 0 && Input.mDown(0)) && Math.hypot(this.vel.x, this.vel.z) < want * 0.45) this.tryStep(world, wx / want, wz / want); // (not while digging: the shovel clears the way)
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.speed > 0.5 && (mv.x || mv.y);
    this.sprinting = sprint && this.moving;
    // footsteps
    if (this.grounded && this.speed > 0.6) {
      this.stepDist += this.speed * dt;
      if (this.stepDist > (sprint ? 1.05 : 0.8)) { this.stepDist = 0; Audio.play(this.inside ? 'stepwood' : 'step', null, { vol: sprint ? 1.2 : 0.9 }); }
    }
    this.camBob += dt * this.speed * 2.1;
    this.landDip = Math.max(0, this.landDip - dt * 3);
    this.shake = Math.max(0, this.shake - dt * 3);
  }
  // Step up onto a knee-high snow ledge, but only when snow really blocks your feet and there's a top to stand on.
  tryStep(world, dx, dz) {
    const s = world.snow; if (!s) return;
    const x = this.pos.x + dx * 0.34, z = this.pos.z + dz * 0.34;
    if (s.sdf(x, this.pos.y + 0.22, z) > 0.12) return; // nothing in front of the feet: not a ledge
    const ok = (y) => s.sdf(x, y + 0.3, z) > 0.27 && s.sdf(x, y + 0.75, z) > 0.27 && s.sdf(x, y + 1.2, z) > 0.27;
    for (const h of [0.3, 0.6]) {
      if (s.sdf(this.pos.x, this.pos.y + h + 1.2, this.pos.z) <= 0.27) return; // no head room to rise
      const y = this.pos.y + h;
      if (ok(y) && s.sdf(x, y - 0.12, z) < 0.2) { // free above, solid snow right under the new footing
        this.pos.y = y; this.pos.x += dx * 0.08; this.pos.z += dz * 0.08; if (this.vel.y < 0) this.vel.y = 0;
        this.stepLag -= h; return; // the camera glides up instead of jumping
      }
    }
  }
  applyCamera(cam, bobOn) {
    const bob = bobOn && this.grounded ? Math.sin(this.camBob) * 0.035 * Math.min(1, this.speed / 4) : 0;
    const shakeX = (Math.random() - 0.5) * this.shake * 0.03, shakeY = (Math.random() - 0.5) * this.shake * 0.03;
    this.stepLag = Math.min(0, this.stepLag * Math.exp(-14 * (this.game.lastDt || 0.016)));
    cam.position.set(this.pos.x, this.pos.y + (this.frozen ? 0.9 : EYE) + Math.abs(bob) - this.landDip * 0.12 + Math.max(-0.6, this.stepLag), this.pos.z);
    cam.rotation.set(this.pitch + shakeY, this.yaw + shakeX, Math.sin(this.camBob * 0.5) * 0.004 * (bobOn ? 1 : 0), 'YXZ');
  }
  eye(out) { return out.set(this.pos.x, this.pos.y + EYE, this.pos.z); }
  dir(out) { const cp = Math.cos(this.pitch); return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }

  // --------- survival ---------
  // env: { exposure 0..1, storm, night, fireWarm (per-sec gain), stoveRoom (bool), coldMul (perks/gear), hungerMul }
  survival(dt, env) {
    if (this.frozen) { this.frozenT += dt; return; }
    const gearCold = (this.gear.has('scarf') ? 0.15 : 0) + (this.gear.has('earmuffs') ? 0.1 : 0) + (this.gear.has('socks') ? 0.1 : 0);
    const coldMul = (env.coldMul || 1) * (1 - gearCold) * (this.buffWarm > 0 ? 0.5 : 1);
    this.buffWarm = Math.max(0, this.buffWarm - dt);
    // warmth
    let drain = 0.3 * (0.15 + env.exposure * 0.85) * (1 + env.storm * 1.8 * env.exposure) * (1 + env.night * 0.5) * coldMul;
    if (this.hunger <= 0) drain *= 1.35;
    if (env.stoveRoom) drain = -2.6;
    let gain = env.fireWarm;
    this.warmth = clamp(this.warmth - drain * dt + gain * dt, 0, 100);
    // hunger
    const hm = (env.hungerMul || 1) * (this.sprinting ? 1.7 : 1);
    this.hunger = clamp(this.hunger - 0.07 * hm * dt, 0, 100);
    // health
    let hp = 0;
    if (this.warmth <= 0) hp -= 1.3;
    if (this.hunger <= 0) hp -= 0.3;
    if (this.warmth > 40 && this.hunger > 20) hp += 0.6;
    const before = this.health;
    this.health = clamp(this.health + hp * dt, 0, 100);
    if (this.health < before - 0.01 && Math.floor(before / 10) !== Math.floor(this.health / 10)) { Audio.play('hurt'); this.game.hud.flash('cold'); }
    if (this.health <= 0 && !this.frozen) this.game.freezeLocal();
  }
}
