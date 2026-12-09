// Crew mates (NPC crooks): trapped in buried cabins until rescued, then follow, dig, warm up, chatter.
import * as THREE from 'three';
import { buildCharacter } from './chars/build.js';
import { moveCharacter, probeGround } from './physics.js';
import { angleDiff, clamp } from './util.js';
import { Audio } from './audio.js';
import { ITEMS } from './items.js';

export const LINES = {
  trapped: ['HELP! I\'m stuck in here!', 'Boss?! Is that you?!', 'I ate all the snacks. Send more snacks!', 'Get me outta this igloo!', 'Hellooo? Anybody?', 'I can hear digging! Over here!'],
  rescued: ['My hero! Let\'s blow this snow-cone stand!', 'Took you long enough!', 'FREEDOM! ...it\'s cold out here.', 'I owe you one, boss!', 'I knew you\'d come back for me!'],
  idle: ['So... what\'s the plan?', 'I\'m not touching anything. Promise.', 'Is digging a crime? Feels like a crime.', 'My toes are popsicles.', 'I could go for a pizza right now.', 'Shh... I think the snow is listening.', 'Nice digging, boss!', 'Who buries a WHOLE village?!', 'This is the worst vacation ever.', 'Snow way we get caught. Get it?', 'If anyone asks, we were never here.', 'I miss my couch.'],
  cold: ['Brrr... need a fire!', 'Can\'t... feel... my nose!', 'Fire! Fire! FIRE please!', 'I\'m turning into a snowman!'],
  warm: ['Ahhh, cozy.', 'Best fire I ever stole.', 'Five more minutes...', 'My fingers work again!'],
  hungry: ['My tummy is louder than the wind.', 'Got any snacks, boss?', 'I\'d trade my mittens for a sandwich.'],
  fed: ['Yum! You\'re the best!', 'Crunchy! Thanks boss!', 'Mmm, stolen goods taste better.'],
  thawed: ['I saw a light... it was a lamp.', 'Who turned me into a popsicle?!', 'Thanks! I was ice-olated.'],
  toasted: ['HOT HOT HOT!', 'My EYEBROWS!', 'Toasty! TOO toasty!', 'I\'m warm now! STOP!'],
  heli: ['THE CHOPPER IS HERE!', 'Our ride is here!', 'Wave! WAVE! They\'re here!'],
  stay: ['Okay, I\'ll wait right here.', 'Guarding this spot. Very official.'],
  follow: ['Right behind you!', 'Let\'s roll!'],
  loot: ['Ooh, shiny!', 'Pocket it! Pocket it!', 'We\'re gonna be rich!'],
  storm: ['Blizzard! Get inside!', 'Find cover, quick!'],
};
export const pick = (a) => a[Math.floor(Math.random() * a.length)];

const _d = new THREE.Vector3();
export class Bot {
  constructor(game, def, idx, x, y, z) {
    this.game = game; this.def = def; this.idx = idx; this.id = 'bot' + idx;
    this.name = def.name;
    this.rig = buildCharacter(def);
    game.scene.add(this.rig.root);
    this.pos = new THREE.Vector3(x, y, z); this.vel = new THREE.Vector3();
    this.yaw = Math.random() * 6.28;
    this.state = 'trapped'; // trapped | follow | stay | warmup | evac
    this.warmth = 70; this.hunger = 80; this.frozen = false; this.frozenT = 0;
    this.leader = null; this.sayT = 2 + Math.random() * 6; this.digCD = 0; this.stuckT = 0; this.lastPos = this.pos.clone();
    this.action = 'idle'; this.actionT = 0; this.heard = false; this.toastT = 0;
    this.pitch = 0.9 + (def.body && def.body.w > 1.1 ? -0.2 : 0) + Math.random() * 0.4;
    this.grounded = true; this.speed = 0; this.targetFire = null; this.portrait = null;
    // network interpolation targets (clients)
    this.net = null;
  }
  say(key, force = false) {
    const g = this.game;
    if (!force && this.sayT > 0) return;
    const text = typeof key === 'string' && LINES[key] ? pick(LINES[key]) : key;
    this.sayT = 7 + Math.random() * 6;
    g.botSay(this, text);
  }
  leaderPos() {
    const g = this.game;
    if (this.leader === 'local' || !this.leader) return g.player.frozen ? null : g.player.pos;
    const r = g.remotes.get(this.leader); return r ? r.pos : g.player.pos;
  }
  update(dt) {
    const g = this.game, w = g.world;
    this.sayT -= dt; this.actionT -= dt; this.toastT -= dt;
    if (this.state === 'evac') { this.rig.root.visible = false; return; }
    if (this.net) { this.netUpdate(dt); return; }
    let want = null, speed = 0;
    const env = g.envAt(this.pos.x, this.pos.y, this.pos.z);
    // ---- survival ----
    if (this.state !== 'trapped') {
      if (!this.frozen) {
        const drain = 0.24 * (0.15 + env.exposure * 0.85) * (1 + env.storm * 1.7 * env.exposure) * (1 + env.night * 0.45);
        this.warmth = clamp(this.warmth - (env.stoveRoom ? -2.6 : drain) * dt + env.fireWarm * dt, 0, 100);
        this.hunger = clamp(this.hunger - 0.06 * dt, 0, 100);
        if (this.warmth <= 0) { this.frozenT += dt; if (this.frozenT > 12) this.freeze(); } else this.frozenT = 0;
      } else if (env.fireWarm > 1.5) { this.frozenT += dt; if (this.frozenT > 5) this.thaw(); }
    }
    if (this.frozen) { this.rig.update(dt, { action: 'frozen' }); this.syncRig(); return; }
    if (this.state === 'trapped') {
      const d = this.pos.distanceTo(g.player.pos);
      if (d < 30 && this.sayT < 0) { this.say('trapped'); this.heard = true; }
      this.yaw += angleDiff(this.yaw, Math.atan2(g.player.pos.x - this.pos.x, g.player.pos.z - this.pos.z)) * Math.min(1, dt * 2) * (d < 12 ? 1 : 0);
      this.rig.update(dt, { speed: 0, grounded: true, action: d < 8 ? 'wave' : 'cold', cold: 0.6 });
      this.syncRig(); return;
    }
    // ---- decide target ----
    const L = this.leaderPos();
    if (this.state === 'warmup') {
      const f = this.targetFire;
      if (!f || !f.lit || this.warmth > 92) { this.state = this.prevState || 'follow'; this.targetFire = null; if (f && f.lit) this.say('warm'); }
      else { want = new THREE.Vector3(f.x, this.pos.y, f.z); const d = Math.hypot(f.x - this.pos.x, f.z - this.pos.z); if (d < Math.max(1.4, f.radius * 0.35)) want = null; speed = 3.6; }
    } else if (this.warmth < 38) {
      // seek a lit fire nearby
      let best = null, bd = 18;
      for (const f of w.fires) if (f.lit && f.kind !== 'beacon') { const d = Math.hypot(f.x - this.pos.x, f.z - this.pos.z); if (d < bd) { bd = d; best = f; } }
      if (best) { this.prevState = this.state; this.state = 'warmup'; this.targetFire = best; }
      else if (this.sayT < 0) this.say('cold');
    }
    // a frozen leader? go chip them out of the ice
    const fl = this.frozenLeader();
    if (fl && this.state !== 'warmup') {
      want = fl.pos; speed = 4.6;
      const d = Math.hypot(fl.pos.x - this.pos.x, fl.pos.z - this.pos.z);
      if (d < 1.7) { want = null; this.thawT = (this.thawT || 0) + dt; this.action = 'search'; this.actionT = 0.2; if (this.thawT > 2.6) { this.thawT = 0; this.say('Hold on boss, I got you!', true); g.doEv({ e: 'thaw', target: fl.id }); } }
    } else if (this.state === 'follow' && L) {
      _d.subVectors(L, this.pos); _d.y = 0; const d = _d.length();
      if (d > 2.4) { want = L; speed = d > 9 ? 5.4 : d > 4 ? 4.2 : 3.0; }
      if (d > 40) this.teleportNear(L); // fell way behind: catches up
    }
    if (this.state === 'evacuating') { want = this.evacTarget; speed = 4.5; }
    // ---- steer ----
    let wx = 0, wz = 0;
    if (want) {
      _d.subVectors(want, this.pos); _d.y = 0; const d = _d.length();
      if (d > 0.1) { _d.multiplyScalar(1 / d); wx = _d.x * speed; wz = _d.z * speed; this.yaw += angleDiff(this.yaw, Math.atan2(_d.x, _d.z)) * Math.min(1, dt * 8); }
      // separation from other bots / players
      for (const o of g.bots) if (o !== this && o.state !== 'trapped') { const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, dd = dx * dx + dz * dz; if (dd < 1.2 && dd > 1e-4) { wx += dx / dd * 0.6; wz += dz / dd * 0.6; } }
    } else if (L && this.state !== 'trapped') {
      this.yaw += angleDiff(this.yaw, Math.atan2(L.x - this.pos.x, L.z - this.pos.z)) * Math.min(1, dt * 2);
    }
    const k = 1 - Math.exp(-10 * dt);
    this.vel.x += (wx - this.vel.x) * k; this.vel.z += (wz - this.vel.z) * k;
    this.vel.y -= 15 * dt;
    // wind push
    if (env.storm > 0.3 && env.exposure > 0.5) { this.vel.x += g.atm.wind.x * 0.05 * dt; this.vel.z += g.atm.wind.z * 0.05 * dt; }
    this.grounded = moveCharacter(w, this.pos, this.vel, dt, 0.3, 1.45) || (this.vel.y <= 0 && probeGround(w, this.pos));
    if (this.grounded && this.vel.y < 0) this.vel.y = 0;
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    // ---- stuck → dig / jump ----
    this.digCD -= dt;
    if (want && speed > 0) {
      const moved = Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
      if (moved < speed * dt * 0.3) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt * 2);
      if (this.stuckT > 0.4 && this.digCD <= 0) {
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        const ax = this.pos.x + fx * 0.75, az = this.pos.z + fz * 0.75;
        const snowAhead = w.snow.solid(ax, this.pos.y + 0.6, az) || w.snow.solid(ax, this.pos.y + 1.2, az);
        if (snowAhead) {
          g.snowOp('c', ax, this.pos.y + 0.55, az, 0.68, true); g.snowOp('c', ax, this.pos.y + 1.22, az, 0.68, true);
          this.action = 'dig'; this.actionT = 0.45; this.digCD = 0.5;
          g.fx.snowBurst(ax, this.pos.y + 1, az, -fx, 0.4, -fz, 6, 0.6);
          Audio.play('dig', this.pos, { range: 22 });
        } else if (this.grounded && this.stuckT > 1.2) { this.vel.y = 5.2; this.stuckT = 0.6; }
      }
      if (this.stuckT > 7) { const Lp = this.leaderPos(); if (Lp) this.teleportNear(Lp); this.stuckT = 0; }
    } else this.stuckT = 0;
    this.lastPos.copy(this.pos);
    // ---- chatter ----
    if (this.sayT < 0 && this.state !== 'trapped') {
      if (this.hunger < 22) this.say('hungry');
      else if (this.warmth < 30) this.say('cold');
      else if (Math.random() < 0.15) this.say('idle'); else this.sayT = 4 + Math.random() * 8;
    }
    // ---- animation ----
    let action = this.actionT > 0 ? this.action : (env.fireWarm > 0.5 && this.speed < 0.5 ? 'warm' : 'idle');
    this.rig.update(dt, { speed: this.speed, grounded: this.grounded, action, cold: 1 - this.warmth / 100 });
    this.syncRig();
  }
  netUpdate(dt) { // interpolate host state
    const n = this.net;
    this.pos.lerp(n.pos, Math.min(1, dt * 10));
    this.yaw += angleDiff(this.yaw, n.yaw) * Math.min(1, dt * 10);
    this.rig.update(dt, { speed: n.speed, grounded: true, action: this.frozen ? 'frozen' : n.action, cold: 1 - this.warmth / 100 });
    this.syncRig();
  }
  syncRig() { this.rig.root.position.copy(this.pos); this.rig.root.rotation.y = this.yaw; }
  frozenLeader() {
    if (this.state !== 'follow') return null;
    const g = this.game;
    if ((this.leader === 'local' || !this.leader) && g.player.frozen) return { pos: g.player.pos, id: g.myId() };
    const r = g.remotes.get(this.leader); if (r && r.frozen) return { pos: r.pos, id: r.id };
    return null;
  }
  teleportNear(L) {
    const g = this.game;
    const a = Math.random() * 6.28;
    for (let i = 0; i < 8; i++) {
      const x = L.x + Math.cos(a + i) * 1.6, z = L.z + Math.sin(a + i) * 1.6;
      if (!g.world.snow.solid(x, L.y + 0.6, z) && !g.world.snow.solid(x, L.y + 1.2, z)) { this.pos.set(x, L.y + 0.05, z); this.vel.set(0, 0, 0); g.fx.puff(x, L.y + 0.8, z, { s0: 0.5, s1: 1.6, life: 0.6, a: 0.8 }); return; }
    }
    this.pos.set(L.x, L.y + 0.05, L.z);
  }
  rescue(leaderId) { this.state = 'follow'; this.leader = leaderId; this.warmth = Math.max(this.warmth, 55); this.say('rescued', true); this.action = 'cheer'; this.actionT = 2; Audio.play('cheer', this.pos); }
  freeze() { this.frozen = true; this.frozenT = 0; Audio.play('freeze', this.pos); this.game.hud.toast(`${this.name} froze solid! Thaw them out!`, null, 'blue'); }
  thaw() { this.frozen = false; this.frozenT = 0; this.warmth = 45; this.say('thawed', true); Audio.play('thaw', this.pos); }
  feed(id) {
    const it = ITEMS[id];
    this.hunger = clamp(this.hunger + (it.hunger || 10), 0, 100); this.warmth = clamp(this.warmth + (it.warmth || 0), 0, 100);
    this.action = 'eat'; this.actionT = 1.2; this.say('fed', true); Audio.play(it.kind === 'drink' ? 'drink' : 'eat', this.pos);
  }
  toast() { if (this.toastT > 0) return; this.toastT = 3; this.warmth = 100; if (this.frozen) this.thaw(); this.action = 'toasted'; this.actionT = 2.2; this.say('toasted', true); }
  dispose() { this.game.scene.remove(this.rig.root); this.rig.dispose(); }
}
