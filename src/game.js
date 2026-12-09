// The game session: world, local player, crew bots, remote players, items, fires, weather, rescue & netcode.
import * as THREE from 'three';
import { generateVillage, WORLD } from './world/village.js';
import { Atmosphere } from './world/sky.js';
import { SNOW_GLOW } from './world/snow.js';
import { buildHelicopter } from './world/props.js';
import { dotTex } from './world/textures.js';
import { ITEMS, rollLoot, itemModel, shovelModel } from './items.js';
import { LocalPlayer, EYE } from './player.js';
import { ViewModel } from './viewmodel.js';
import { FX } from './fx.js';
import { Bot, LINES, pick } from './bots.js';
import { buildCharacter } from './chars/build.js';
import { ROSTER, getChar } from './chars/roster.js';
import { portrait } from './chars/portrait.js';
import { HUD } from './ui/hud.js';
import { MapView } from './ui/map.js';
import { Tutorial } from './ui/tutorial.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Profile } from './save.js';
import { RNG, clamp, lerp, smoothstep, angleDiff, hashStr, fmtTime, damp } from './util.js';
import { moveCharacter } from './physics.js';

const SURNAMES = ['Pickering', 'Frost', 'Mittens', 'Bramble', 'Toffee', 'Puddle', 'Crumpet', 'Gumdrop', 'Snowberry', 'Wobble', 'Biscotti', 'Fumble', 'Nutmeg', 'Waddle', 'Pebble', 'Muffin'];
const CASE_TITLES = ['The Great Snow-In', 'Frozen Assets', 'The Big Chill', 'Cold Feet', 'Snow Place Like Home', 'The Icy Getaway', 'Blizzard of Oz-ish', 'An Ice Little Heist', 'Brrr-glary', 'The Flurry Job'];
const ACT = ['idle', 'dig', 'warm', 'cold', 'frozen', 'cheer', 'wave', 'eat', 'search', 'toasted', 'carry'];
const PART_NAMES = { antenna: 'Radio Antenna', battery: 'Radio Battery', crystal: 'Tuning Crystal' };
const HELI_ETA = 150;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

export class Game {
  constructor(app, opts) {
    this.app = app; this.renderer = app.renderer; this.opts = opts;
    this.net = opts.net || null;
    this.seed = opts.seed;
    this.isHost = !this.net || !this.net.active || this.net.isHost;
    this.charDef = getChar(opts.charId);
    this.name = opts.name || 'You';
    this.ready = false; this.paused = false; this.over = false;
    this.time = 0; this.realTime = 0;
    this.remotes = new Map(); this.items = new Map(); this.bots = [];
    this.discovered = new Set(); this.pin = null;
    this.opsLog = [];
    this.team = { parts: { antenna: false, battery: false, crystal: false }, installed: false, clues: [false, false, false], called: false, padClear: 0, evac: [] };
    this.heli = { state: 'none', eta: 0, t: 0, pos: new THREE.Vector3(64, 60, -80), yaw: 0, mesh: null };
    this.weather = { phase: 'calm', t: 0, dur: 240, storm: 0.08 };
    this.stats = { dug: 0, fires: 0, eaten: 0, searched: 0, rescued: 0, frozen: 0, startCoins: Profile.data.coins };
    this.leftHideout = false; this.evacuated = false;
    this.hold = { target: null, t: 0 };
    this.timers = { netP: 0, netBots: 0, netWS: 0, pad: 0, melt: 0, refill: 0, discover: 0, map: 0 };
    this.focus = null; this.tut = null;
    this.firstPlay = !Profile.data.tutorialDone;
    this.lampSrc = [];
    this.vmBusy = false;
  }

  // ---------------------------------------------------------------- build
  async build(progress = () => { }) {
    const r = this.renderer;
    const scene = this.scene = new THREE.Scene();
    const q = this.app.quality;
    progress(0.08, 'Burying the village in snow...');
    await tick();
    const world = this.world = generateVillage(this.seed, { crewCount: 3 });
    // name the houses so clues can point at them
    const rng = new RNG(this.seed + 99); const sn = rng.shuffle(SURNAMES.slice()); let si = 0;
    for (const b of world.buildings) { b.display = (b.type === 'house' || b.type === 'cabin' || b.type === 'crew') ? `${sn[si++ % sn.length]} ${b.type === 'house' ? 'House' : 'Cabin'}` : b.name; }
    this.caseNo = String(100 + (this.seed % 900)).padStart(3, '0');
    this.caseTitle = CASE_TITLES[this.seed % CASE_TITLES.length];
    progress(0.3, 'Stacking firewood...');
    await tick();
    // the town square bonfire has been burning all night: it melted a cosy cave around itself
    const bon = world.fires.find(f => f.kind === 'bonfire');
    if (bon) { world.snow.carve(bon.x, 1.4, bon.z, 3.6); world.snow.carve(bon.x, 0.6, bon.z, 3.4); }
    // initial fires: hideout stove + bonfire
    const hide = world.hideout;
    if (hide.stove != null) { const f = world.fires[hide.stove]; f.lit = true; f.fuel = 240; }
    if (bon) { bon.lit = true; bon.fuel = 420; }
    for (const f of world.fires) if (f.kind === 'beacon') f.fuel = 0;
    // replay snow ops for late joiners
    if (this.opts.welcome) this.applyWelcome(this.opts.welcome);
    progress(0.45, 'Shaping snowdrifts...');
    await tick();
    world.snow.buildAll();
    scene.add(world.group);
    progress(0.62, 'Hanging the lamps...');
    await tick();
    this.atm = new Atmosphere(scene, q === 'low' ? 'low' : q === 'med' ? 'med' : 'high');
    this.atm.time01 = this.opts.welcome ? this.opts.welcome.ws.tod : 0.1;
    this.camera = new THREE.PerspectiveCamera(Profile.data.settings.fov, innerWidth / innerHeight, 0.05, 700);
    scene.add(this.camera);
    this.flash = new THREE.SpotLight(0xfff2d6, 0, 26, 0.5, 0.6, 1.2); this.flash.position.set(0.15, -0.15, 0); this.camera.add(this.flash); this.camera.add(this.flash.target); this.flash.target.position.set(0, 0, -5);
    this.fx = new FX(scene);
    this.vm = new ViewModel(); this.vm.setCharacter(this.charDef); this.vm.setBigShovel(false);
    this.hud = new HUD(); this.map = new MapView(this);
    this.lampSrc = world.lamps;
    // player
    this.player = new LocalPlayer(this);
    // start in a clear corner of the hideout, looking at the (buried) front door
    {
      const hb = world.hideout, d = world.doors[hb.door];
      const c = Math.cos(hb.rot), s2 = Math.sin(hb.rot), lx = -1.55, lz = -0.9;
      const sx = hb.x + lx * c + lz * s2, sz = hb.z - lx * s2 + lz * c;
      world.spawn = { x: sx, y: 0.17, z: sz, yaw: Math.atan2(-(d.x - sx), -(d.z - sz)) };
    }
    const sp = world.spawn;
    this.player.spawnAt(sp.x, sp.y + 0.05, sp.z, sp.yaw);
    if (Profile.perkLevel('boots')) { }
    // fixed pocket count + backpack perk not present: perks
    progress(0.75, 'Waking up the crew...');
    await tick();
    // crew bots
    const crng = new RNG(this.seed + 5);
    const pool = crng.shuffle(ROSTER.filter(c => c.id !== this.charDef.id));
    world.trapped.forEach((t, i) => {
      const def = pool[i];
      const b = new Bot(this, def, i, t.pos[0], 0.17, t.pos[1]);
      const sh = shovelModel(false); sh.scale.setScalar(0.75); sh.rotation.set(Math.PI / 2 + 0.3, 0, 0); sh.position.set(0, -0.04, 0.02); b.rig.handR.add(sh);
      this.bots.push(b);
      b.portrait = portrait(r, def);
    });
    this.portraitSelf = portrait(r, this.charDef);
    // helicopter
    this.heli.mesh = buildHelicopter(); this.heli.mesh.visible = false; scene.add(this.heli.mesh);
    this.heli.light = new THREE.SpotLight(0xffffff, 0, 60, 0.45, 0.5, 1); this.heli.mesh.add(this.heli.light); this.heli.mesh.add(this.heli.light.target); this.heli.light.target.position.set(0, -10, 2);
    // fire glow sprites for item highlights
    this.itemGlowTex = dotTex();
    // apply welcome state (late join)
    if (this.opts.welcome) this.applyWelcomeState(this.opts.welcome);
    // network handlers
    if (this.net && this.net.active) this.setupNet();
    // pre-sync fire visuals
    for (const f of world.fires) this.fx.syncFire(f);
    progress(0.9, 'Hiding the snacks...');
    await tick();
    // warm up shaders
    this.camera.position.set(sp.x, 1.4, sp.z);
    r.compile(scene, this.camera);
    this.player.applyCamera(this.camera, false);
    this.onResize();
    this.ready = true;
    progress(1, 'Ready!');
  }

  // ---------------------------------------------------------------- start
  start() {
    const H = this.hud;
    Audio.setMusic('calm');
    if (this.firstPlay) this.startTutorial();
    else setTimeout(() => {
      H.showCard('THE VILLAGE IS<br>BURIED IN SNOW', `Case #${this.caseNo}: ${this.caseTitle}`, 4.2);
      Audio.play('objective');
    }, 400);
    setTimeout(() => this.botLineAll(), 5000);
    // starter perks
    const snacks = Profile.perkLevel('snacks');
    const pool = ['choco', 'cocoa', 'handwarmer'];
    for (let i = 0; i < snacks; i++) this.player.give(pool[i]);
    this.updateHUD(0);
  }
  startTutorial() {
    if (this.tut) this.tut.dispose();
    this.firstPlay = true; this.tut = new Tutorial(this);
    setTimeout(() => { if (this.tut && !this.over) { this.tut.showGoal(); Audio.play('objective'); } }, 400);
  }
  botLineAll() { /* crew shout from their cabins once the run begins */ for (const b of this.bots) b.sayT = 1 + Math.random() * 6; }

  // ---------------------------------------------------------------- env / helpers
  insideBuilding(x, y, z) {
    for (const b of this.world.buildings) { const i = b.inner; if (i && x > i.minx && x < i.maxx && z > i.minz && z < i.maxz && y < i.maxy) return b; }
    return null;
  }
  envAt(x, y, z) {
    const w = this.world, inside = this.insideBuilding(x, y, z);
    const cover = inside ? 1 : w.snow.coverAbove(x, y + 1.2, z);
    const exposure = inside ? 0.1 : 1 - cover * 0.8;
    let fireWarm = 0, stoveRoom = false;
    for (const f of w.fires) {
      if (!f.lit) continue;
      if (f.kind === 'stove') { if (inside && f.building === inside.id) stoveRoom = true; continue; }
      const d = Math.hypot(f.x - x, (f.y - y) * 0.6, f.z - z), R = f.radius || 4.5;
      if (d < R) fireWarm += 10 * Math.pow(1 - d / R, 0.6) * (f.kind === 'beacon' ? 0.5 : 1);
    }
    if (inside && inside.stove != null && w.fires[inside.stove].lit) { stoveRoom = true; fireWarm += 1.5; }
    const night = smoothstep(0.8, 0.98, this.atm.time01);
    return { inside, cover, exposure, fireWarm: Math.min(fireWarm, 12), stoveRoom, storm: this.atm.storm, night };
  }
  snowOp(k, x, y, z, r, fromBot = false, remote = false) {
    const s = this.world.snow;
    const vol = k === 'c' ? s.carve(x, y, z, r) : s.add(x, y, z, r);
    if (k === 'c' && vol < (remote ? 1e-4 : 0.015)) return vol; // (almost) nothing changed: not worth replicating
    const o = [k === 'c' ? 0 : 1, Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(z * 100) / 100, Math.round(r * 100) / 100];
    this.opsLog.push(...o);
    if (this.net && this.net.active && !remote && (!fromBot || this.net.isHost)) {
      if (this._opBatch) this._opBatch.push(...o); else this.net.send({ t: 'op', o });
    }
    return vol;
  }
  botSay(bot, text) {
    this.hud.say(bot.id, text, 3.8);
    Audio.voice(text, bot.pitch, bot.pos);
    if (this.net && this.net.active && this.net.isHost) this.net.send({ t: 'say', id: bot.idx, text });
  }
  get pocketsFree() { return this.player.slots.some(s => !s); }

  // ---------------------------------------------------------------- main update
  update(dt) {
    if (!this.ready) return;
    this.realTime += dt; this.lastDt = dt;
    const P = this.player, w = this.world;
    const playing = !this.paused && !this.over && !this.evacuated;
    if (playing) this.time += dt;
    const ctl = playing && (Input.locked || Input.isTouch) && !this.map.open && !this.uiOpen;
    // ---- look & move ----
    const [ldx, ldy] = Input.consumeLook();
    if (ctl && !P.frozen) P.look(ldx, ldy, Profile.data.settings.sens, Profile.data.settings.invert);
    const env = this.env = this.envAt(P.pos.x, P.pos.y, P.pos.z);
    P.exposure = env.exposure; P.inside = env.inside;
    if (!this.evacuated) {
      if (ctl) P.move(dt, w, { boots: Profile.perkLevel('boots'), wind: this.atm.storm > 0.3 ? this.atm.wind : null });
      else if (playing) { P.vel.x *= 0.8; P.vel.z *= 0.8; P.vel.y -= 15 * dt; P.grounded = moveCharacter(w, P.pos, P.vel, dt, 0.3, 1.5); }
      if (P.pos.y < -5) P.spawnAt(w.spawn.x, w.spawn.y + 0.1, w.spawn.z, w.spawn.yaw);
    }
    // ---- actions ----
    if (ctl) this.handleActions(dt);
    else { this.hold.t = 0; }
    // ---- survival ----
    if (playing) {
      P.survival(dt, { exposure: env.exposure, storm: env.storm, night: env.night, fireWarm: env.fireWarm, stoveRoom: env.stoveRoom, coldMul: 1 - Profile.perkLevel('undies') * 0.06, hungerMul: 1 - Profile.perkLevel('belly') * 0.07 });
      if (P.fireBreath > 0) this.fireBreath(dt);
    }
    // ---- world systems ----
    this.updateWorld(dt);
    for (const b of this.bots) b.update(dt);
    for (const r of this.remotes.values()) this.updateRemote(r, dt);
    this.updateItems(dt);
    this.updateDoors(dt);
    // ---- camera, atmosphere ----
    if (this.evacuated) this.heliCam(dt); else P.applyCamera(this.camera, Profile.data.settings.bob);
    this.atm.indoor = damp(this.atm.indoor, env.inside ? 1 : env.cover > 0.7 ? 0.7 : 0, 3, dt);
    const ao = this.atm.update(dt, this.realTime, this.camera.position, this.renderer.getPixelRatio());
    SNOW_GLOW.value = 1 + ao.night * 0.6;
    this.flash.intensity = P.flashlight && !this.evacuated ? 22 : 0;
    w.snow.update(P.pos.x, P.pos.z, 3);
    this.fx.update(dt, this.realTime, this.camera, w, this.lampSrc);
    if (w.flag) { const p = w.flag.geometry.attributes.position; if (!w.flag.userData.base) w.flag.userData.base = Float32Array.from(p.array); const B = w.flag.userData.base; for (let i = 0; i < p.count; i++) { const x = B[i * 3]; p.setZ(i, Math.sin(x * 3 + this.realTime * 6) * 0.12 * (x + 0.8) * (0.4 + this.atm.storm)); } p.needsUpdate = true; }
    // radio screen glow
    if (w.radio && w.radio.screen) w.radio.screen.material.color.setHex(this.team.called ? 0x2aff6a : this.team.installed ? (Math.sin(this.realTime * 4) > 0 ? 0x1aaa3a : 0x0b3a0b) : 0x0b1a0b);
    // ---- viewmodel ----
    const sel = P.selItem;
    this.vm.setHeld(sel ? sel.id : null);
    this.vm.update(dt, {
      moving: P.moving, sprint: P.sprinting, grounded: P.grounded, compassUp: P.compassUp, look: [ldx, ldy],
      warmFire: env.fireWarm > 2.5, fireWarm: Math.min(1, env.fireWarm / 6), flashlight: P.flashlight, torchOn: this.torchOn,
      hidden: P.frozen || this.evacuated || this.map.open, light: { hemiI: this.atm.hemi.intensity * (1 - this.atm.indoor * 0.25), hemiColor: this.atm.hemi.color, sunI: this.atm.sun.intensity * (1 - this.atm.indoor * 0.8) },
      needle: angleDiff(P.yaw, 0), goal: this.goalAngle(),
    });
    // ---- audio ----
    let fireNear = 0; for (const f of w.fires) if (f.lit) { const d = Math.hypot(f.x - P.pos.x, f.y - P.pos.y, f.z - P.pos.z); fireNear = Math.max(fireNear, clamp(1 - d / 9, 0, 1) * (f.kind === 'stove' ? 0.6 : 1)); }
    let heliA = 0; if (this.heli.mesh.visible) heliA = clamp(1 - this.heli.pos.distanceTo(P.pos) / 140, 0, 1);
    Audio.setListener(P.pos.x, P.pos.y + 1.3, P.pos.z, P.yaw);
    Audio.ambience(dt, { wind: (0.15 + this.atm.storm * 0.85) * (env.inside ? 0.3 : 1 - env.cover * 0.5), indoor: env.inside ? 1 : env.cover * 0.6, fire: fireNear, heli: heliA, torch: this.torchOn, static: this.radioStatic || 0, tone: this.radioTone || 0 });
    Audio.setMusic(this.heli.state === 'hover' || (this.team.called && this.heli.eta < 40 && this.heli.state === 'incoming') ? 'action' : this.weather.phase === 'storm' ? 'storm' : 'calm');
    // ---- hud ----
    this.updateHUD(dt);
    // ---- net ----
    if (this.net && this.net.active) this.netTick(dt);
    // ---- discovery ----
    this.timers.discover -= dt;
    if (this.timers.discover < 0) {
      this.timers.discover = 0.5;
      for (const b of w.buildings) if (!this.discovered.has(b.id) && Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < Math.max(b.w, b.d) / 2 + 9) { this.discovered.add(b.id); if (b.type !== 'hideout' && b.type !== 'crew') this.hud.toast(`Found: ${b.display}`, null, ''); }
      if (!this.leftHideout && !(env.inside && env.inside.type === 'hideout') && Math.hypot(w.hideout.x - P.pos.x, w.hideout.z - P.pos.z) > 7) { this.leftHideout = true; Audio.play('objective'); this.hud.toast('You dug your way out!', null, 'green'); }
    }
    if (this.map.open) { this.timers.map -= dt; if (this.timers.map < 0) { this.timers.map = 0.25; this.map.draw(); } }
    Input.endFrame();
  }

  // ---------------------------------------------------------------- input actions
  handleActions(dt) {
    const P = this.player;
    if (P.frozen) return;
    // hotbar
    const nSlots = P.slots.length + 1;
    for (let i = 0; i < nSlots; i++) if (Input.pressed('Digit' + (i + 1))) { P.sel = i; Audio.play('select'); this.vm.state.swap = 1; }
    if (Input.wheel) { P.sel = (P.sel + Input.wheel + nSlots) % nSlots; Audio.play('select'); Input.wheel = 0; }
    if (Input.pressed('KeyQ')) { P.sel = P.sel === 0 ? (this.lastSel || 1) : 0; if (P.sel) this.lastSel = P.sel; Audio.play('select'); }
    if (P.sel > 0) this.lastSel = P.sel;
    if (P.sel > P.slots.length) P.sel = 0;
    if (Input.pressed('KeyC')) { P.compassUp = !P.compassUp; Audio.play('click'); }
    if (Input.pressed('KeyF')) { P.flashlight = !P.flashlight; Audio.play('click'); }
    if (Input.pressed('KeyH')) this.crewCommand();
    if (Input.pressed('KeyG')) this.giveOrDrop();
    // focus & interact
    this.focus = this.findFocus();
    const f = this.focus;
    if (f) {
      if (f.hold) {
        if (Input.down('KeyE') && this.hold.target === f.key) {
          this.hold.t += dt / f.hold;
          if (f.holdAnim === 'search' && Math.random() < dt * 5) Audio.play('search', f.pos);
          if (this.hold.t >= 1) { this.hold.t = 0; this.hold.target = null; f.act(); }
        } else if (Input.pressed('KeyE')) { this.hold.target = f.key; this.hold.t = 0; }
        else if (!Input.down('KeyE')) { this.hold.t = 0; this.hold.target = null; }
      } else if (Input.pressed('KeyE')) f.act();
    } else this.hold.t = 0;
    // primary / secondary
    P.digCD -= dt; P.useCD -= dt; P.packCD -= dt;
    this.torchOn = false;
    const it = P.selItem;
    if (P.sel === 0) {
      if (Input.mDown(0) && P.digCD <= 0) this.dig();
      if (Input.mDown(2) && P.packCD <= 0) this.pack();
    } else if (it) {
      const def = ITEMS[it.id];
      if (it.id === 'blowtorch') { if (Input.mDown(0)) this.useTorch(dt, it); }
      else if (Input.mPressed(0) && P.useCD <= 0) this.useItem(it, def);
    } else if (Input.mPressed(0)) { P.sel = 0; }
  }

  dig() {
    const P = this.player, w = this.world;
    const gl = Profile.perkLevel('gloves');
    const big = P.bigShovel;
    const dur = (big ? 0.28 : 0.32) / (1 + gl * 0.08);
    P.digCD = dur; this.vm.trigger('dig', dur);
    P.eye(_v); P.dir(_v2);
    const reach = 3.0;
    let hit = w.snow.raycast(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, reach);
    const box = w.colliders.raycast(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, reach, b => b.on);
    if (!hit && !(box.box && box.t < 2.2)) { // plow assist: aiming over a wall you're walking into still digs it
      const hx = -Math.sin(P.yaw), hz = -Math.cos(P.yaw);
      for (const h of [0.7, 1.15, 0.3]) { const x = P.pos.x + hx * 0.65, y = P.pos.y + h, z = P.pos.z + hz * 0.65; if (w.snow.solid(x, y, z)) { hit = { x, y, z, dist: 0.9 }; break; } }
    }
    if (box.box && (!hit || box.t < hit.dist)) {
      if (box.t < 2.2) { setTimeout(() => { Audio.play('clang'); this.fx.spark(_v.x + _v2.x * box.t, _v.y + _v2.y * box.t, _v.z + _v2.z * box.t, { vy: 1, life: 0.3, col: [1, 1, 0.8] }); }, dur * 300); P.shake = 0.4; }
      return;
    }
    if (!hit) return;
    // the scoop where the shovel lands (all of this swing's snow edits go out as one network message)
    this._opBatch = [];
    let vol = this.snowOp('c', hit.x + _v2.x * 0.3, hit.y + _v2.y * 0.3, hit.z + _v2.z * 0.3, big ? 1.0 : 0.85);
    // plus a body-sized tunnel from you to just past the scoop, so you can always walk into what you dug:
    // level when looking ahead, a ramp when looking up or down, a shaft when looking straight up/down
    const ap = Math.abs(P.pitch);
    if (ap < 1.05) {
      const slope = Math.sign(P.pitch) * clamp((ap - 0.3) * 1.15, 0, 0.72);
      const hx = -Math.sin(P.yaw), hz = -Math.cos(P.yaw), k = Math.tan(slope);
      const R = big ? 1.08 : 0.98;
      const len = Math.hypot(hit.x - P.pos.x, hit.z - P.pos.z) + (big ? 1.0 : 0.8);
      let y0 = P.pos.y + R - 0.02; // floor stays at your feet...
      // ...and a level tunnel stays level: keep the floor of the tunnel you're already in, even if you've ridden up its side
      const T = this.lastTunnel;
      if (slope === 0 && T && Math.hypot(P.pos.x - T.x, P.pos.z - T.z) < 4 && Math.abs(y0 - T.y0) < 0.6) y0 = Math.min(y0, T.y0);
      for (let d = 0.35; d <= len + 0.01; d += 0.45) vol += this.snowOp('c', P.pos.x + hx * d, y0 + Math.max(-1.6, d * k), P.pos.z + hz * d, R);
      this.lastTunnel = { x: P.pos.x + hx * len, z: P.pos.z + hz * len, y0: y0 + Math.max(-1.6, len * k) };
    }
    const batch = this._opBatch; this._opBatch = null;
    if (batch.length && this.net && this.net.active) this.net.send({ t: 'op', o: batch });
    this.stats.dug += vol; Profile.data.stats.dug += vol;
    P.hunger = Math.max(0, P.hunger - 0.03 * (1 - Profile.perkLevel('belly') * 0.07));
    P.shake = 0.35;
    this.fx.snowBurst(hit.x + _v2.x * 0.15, hit.y, hit.z + _v2.z * 0.15, -_v2.x * 0.35, 0.6, -_v2.z * 0.35, 12, 0.8);
    Audio.play('dig');
    w.snow.update(P.pos.x, P.pos.z, 4);
  }
  pack() {
    const P = this.player, w = this.world;
    P.packCD = 0.4; this.vm.trigger('pack');
    P.eye(_v); P.dir(_v2);
    const hit = w.snow.raycast(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 2.7);
    let px, py, pz;
    if (hit) { px = hit.x - _v2.x * 0.25; py = hit.y - _v2.y * 0.25; pz = hit.z - _v2.z * 0.25; }
    else { px = _v.x + _v2.x * 2.0; py = _v.y + _v2.y * 2.0; pz = _v.z + _v2.z * 2.0; }
    // don't bury yourself or others
    const near = (x, y, z) => Math.hypot(px - x, (py - y) * 0.8, pz - z) < 1.15;
    if (near(P.pos.x, P.pos.y + 0.75, P.pos.z) || this.bots.some(b => near(b.pos.x, b.pos.y + 0.75, b.pos.z)) || [...this.remotes.values()].some(r => near(r.pos.x, r.pos.y + 0.75, r.pos.z))) { Audio.play('error'); return; }
    const box = w.colliders.raycast(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 2.2, b => b.on);
    if (box.box && box.t < (hit ? hit.dist : 2.0)) { Audio.play('error'); return; }
    this.snowOp('a', px, py, pz, 0.55);
    this.fx.snowBurst(px, py, pz, 0, 0.5, 0, 6, 0.4);
    Audio.play('pack', { x: px, y: py, z: pz });
    w.snow.update(P.pos.x, P.pos.z, 4);
  }
  useItem(it, def) {
    const P = this.player;
    if (['food', 'drink', 'warm', 'med'].includes(def.kind)) {
      P.useCD = 1.0;
      this.vm.trigger(def.kind === 'drink' ? 'drink' : 'eat');
      setTimeout(() => {
        if (def.hunger) P.hunger = clamp(P.hunger + def.hunger, 0, 100);
        if (def.warmth) P.warmth = clamp(P.warmth + def.warmth, 0, 100);
        if (def.health) P.health = clamp(P.health + def.health, 0, 100);
        if (def.buff) P.buffWarm = def.buff;
        if (def.fireBreath) { P.fireBreath = 4; this.hud.showCard('🔥 SPICY! 🔥', 'Press and hold LEFT CLICK to breathe fire!', 2.5); this.unlockAch('dragon'); }
        if (def.kind === 'food' || def.kind === 'drink') { this.stats.eaten++; Profile.data.stats.eaten++; }
        if (def.warmth > 20) this.fx.steam(P.pos.x, P.pos.y + 1.2, P.pos.z, 5);
      }, 450);
      Audio.play(def.kind === 'drink' ? 'drink' : def.kind === 'med' ? 'pickup' : 'eat');
      P.consume(it.id);
      return;
    }
    if (it.id === 'wood') {
      const f = this.focus && this.focus.fire;
      if (f) { this.fuelFire(f); return; }
      this.placeCampfire(); return;
    }
    if (it.id === 'matches' || it.id === 'flare') {
      const f = this.focus && this.focus.fire;
      if (f) { this.lightFire(f); return; }
      if (it.id === 'flare') { this.plantFlare(); return; }
      this.hud.toast('Aim at a fire, stove or beacon to light it', null); Audio.play('error'); P.useCD = 0.5; return;
    }
    if (it.id === 'fuel') {
      const bt = P.slots.find(s => s && s.id === 'blowtorch');
      if (bt) { bt.uses = 100; P.consume('fuel'); this.hud.toast('Blowtorch refuelled!', 'blowtorch', 'green'); Audio.play('pickup'); P.useCD = 0.5; return; }
      const f = this.focus && this.focus.fire;
      if (f) { P.consume('fuel'); this.doEv({ e: 'fire', id: f.id, lit: f.lit, fuel: f.fuel + 180 }); Audio.play('whoosh', f); this.hud.toast('Fire super-fuelled!', 'fuel'); P.useCD = 0.5; return; }
      this.hud.toast('Use it on a fire, or carry it to refuel a blowtorch'); Audio.play('error'); P.useCD = 0.5;
    }
  }
  // blowtorch: melts snow, lights fires, warms (toasts) friends
  useTorch(dt, it) {
    const P = this.player, w = this.world;
    if (it.uses <= 0) { if (Input.mPressed(0)) { Audio.play('fizzle'); this.hud.toast('Out of fuel! Find a Fuel Canister', 'fuel'); } return; }
    this.torchOn = true;
    it.uses = Math.max(0, it.uses - dt * 2.2);
    P.eye(_v); P.dir(_v2);
    this.vm.nozzleWorld(this.camera, _v3);
    this.fx.flame(_v3.x, _v3.y, _v3.z, _v2.x, _v2.y, _v2.z, 3);
    this.fx.light(_v3.x + _v2.x * 1.5, _v3.y + _v2.y * 1.5, _v3.z + _v2.z * 1.5, 0xff8a30, 4, 7);
    this.torchT = (this.torchT || 0) - dt;
    if (this.torchT > 0) return;
    this.torchT = 0.12;
    const hit = w.snow.raycast(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 3.2);
    if (hit) { this.stats.dug += this.snowOp('c', hit.x + _v2.x * 0.2, hit.y + _v2.y * 0.2, hit.z + _v2.z * 0.2, 0.55); this.fx.steam(hit.x, hit.y, hit.z, 2); w.snow.update(P.pos.x, P.pos.z, 4); }
    this.flameHits(_v, _v2, 3.5);
  }
  fireBreath(dt) {
    const P = this.player;
    P.fireBreath -= dt;
    if (!Input.mDown(0) || P.sel !== 0 && P.selItem) return;
    P.eye(_v); P.dir(_v2);
    this.fx.flame(_v.x + _v2.x * 0.4, _v.y - 0.15 + _v2.y * 0.4, _v.z + _v2.z * 0.4, _v2.x, _v2.y, _v2.z, 4);
    this.fx.light(_v.x + _v2.x * 2, _v.y, _v.z + _v2.z * 2, 0xff8a30, 5, 8);
    this.torchOn = true;
    this.breathT = (this.breathT || 0) - dt; if (this.breathT > 0) return; this.breathT = 0.15;
    const hit = this.world.snow.raycast(_v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, 3.5);
    if (hit) { this.snowOp('c', hit.x, hit.y, hit.z, 0.6); this.fx.steam(hit.x, hit.y, hit.z, 2); }
    this.flameHits(_v, _v2, 4);
  }
  flameHits(o, d, range) {
    const P = this.player;
    for (const f of this.world.fires) if (!f.lit) { const t = rayPoint(o, d, f.x, f.y + 0.3, f.z); if (t.d < 0.9 && t.t < range) { if (f.fuel < 5 && f.kind !== 'beacon') this.doEv({ e: 'fire', id: f.id, lit: true, fuel: Math.max(f.fuel, 25) }); else this.doEv({ e: 'fire', id: f.id, lit: true, fuel: Math.max(f.fuel, f.kind === 'beacon' ? 400 : 30) }); this.firesLit(); Audio.play('ignite', f); } }
    for (const b of this.bots) if (b.state !== 'trapped') { const t = rayPoint(o, d, b.pos.x, b.pos.y + 0.9, b.pos.z); if (t.d < 0.8 && t.t < range && b.toastT <= 0) { this.doEv({ e: 'toast', target: b.id }); this.unlockAch('toasty'); } }
    for (const r of this.remotes.values()) { const t = rayPoint(o, d, r.pos.x, r.pos.y + 0.9, r.pos.z); if (t.d < 0.8 && t.t < range && !(r.toastT > 0)) { r.toastT = 3; this.doEv({ e: 'toast', target: r.id }); this.unlockAch('toasty'); } }
  }
  firesLit() { this.stats.fires++; Profile.data.stats.fires++; }
  fuelFire(f) {
    const P = this.player;
    if (!P.consume('wood')) { this.hud.toast('You need Firewood', 'wood'); Audio.play('error'); return; }
    const add = f.kind === 'bonfire' ? 70 : f.kind === 'stove' ? 120 : f.kind === 'beacon' ? 400 : 90;
    this.doEv({ e: 'fire', id: f.id, lit: f.lit, fuel: Math.min(600, f.fuel + add) });
    Audio.play('thud', f); P.useCD = 0.4;
    this.fx.snowBurst(f.x, f.y + 0.3, f.z, 0, 1, 0, 0);
    this.hud.toast(f.lit ? 'Added firewood' : 'Firewood added. Now light it!', 'wood');
  }
  lightFire(f) {
    const P = this.player;
    if (this.world.snow.solid(f.x, f.y + 0.35, f.z)) { this.hud.toast('It\'s buried! Dig it out first'); Audio.play('error'); return; }
    if (f.lit) { this.hud.toast('Already burning! Add firewood to keep it going'); return; }
    if (f.fuel <= 0 && f.kind !== 'beacon') {
      if (P.has('wood')) { P.consume('wood'); f.fuel = f.kind === 'stove' ? 120 : 90; }
      else { this.hud.toast('Needs firewood first', 'wood'); Audio.play('error'); return; }
    }
    if (f.kind === 'beacon' && f.fuel <= 0) {
      if (P.has('wood')) { P.consume('wood'); f.fuel = 400; }
      else if (!P.has('flare')) { this.hud.toast('The beacon needs Firewood (or use a Flare)', 'wood'); Audio.play('error'); return; }
    }
    const ig = P.useIgniter();
    if (!ig) { this.hud.toast('Need Matches, a Flare or a Blowtorch', 'matches'); Audio.play('error'); return; }
    if (ig === 'flare' && f.fuel <= 0) f.fuel = f.kind === 'beacon' ? 400 : 120;
    Audio.play(ig === 'matches' ? 'match' : ig === 'flare' ? 'flare' : 'whoosh', f);
    setTimeout(() => Audio.play('ignite', f), 250);
    this.doEv({ e: 'fire', id: f.id, lit: true, fuel: f.fuel });
    this.firesLit(); P.useCD = 0.6;
    this.hud.toast(f.kind === 'beacon' ? 'Signal beacon lit!' : f.kind === 'stove' ? 'Stove lit! This room will get cozy.' : 'Fire lit! Warm up!', null, 'gold');
  }
  placeCampfire() {
    const P = this.player, w = this.world;
    P.eye(_v); P.dir(_v2);
    const fwd = _v3.set(_v2.x, 0, _v2.z).normalize();
    const x = P.pos.x + fwd.x * 1.4, z = P.pos.z + fwd.z * 1.4;
    // find floor below that point
    let y = P.pos.y;
    if (w.snow.solid(x, y + 0.3, z)) { this.hud.toast('No room here — dig a space first'); Audio.play('error'); return; }
    for (let i = 0; i < 20 && y > 0 && !w.snow.solid(x, y - 0.1, z); i++) y -= 0.1;
    if (this.insideBuilding(x, y, z)) { this.hud.toast('Not indoors! Use the stove instead'); Audio.play('error'); return; }
    if (w.fires.some(f => Math.hypot(f.x - x, f.z - z) < 2 && Math.abs(f.y - y) < 2)) { this.hud.toast('There\'s already a fire here'); Audio.play('error'); return; }
    P.consume('wood');
    this.doEv({ e: 'newfire', id: w.fires.length, kind: 'camp', x, y, z, fuel: 90 });
    Audio.play('thud', { x, y, z }); P.useCD = 0.5;
    this.hud.toast('Campfire built! Light it with Matches', 'wood');
  }
  plantFlare() {
    const P = this.player, w = this.world;
    P.dir(_v2); const fwd = _v3.set(_v2.x, 0, _v2.z).normalize();
    const x = P.pos.x + fwd.x * 1.2, z = P.pos.z + fwd.z * 1.2; let y = P.pos.y; for (let i = 0; i < 20 && y > 0 && !w.snow.solid(x, y - 0.1, z); i++) y -= 0.1;
    P.consume('flare');
    this.doEv({ e: 'newfire', id: w.fires.length, kind: 'flare', x, y, z, fuel: 75, lit: true });
    Audio.play('flare', { x, y, z }); P.useCD = 0.5;
  }

  // ---------------------------------------------------------------- focus / interactions
  findFocus() {
    const P = this.player, w = this.world;
    P.eye(_v); P.dir(_v2);
    let best = null, bestS = -1;
    const consider = (x, y, z, range, mk, own = null, cone = 0.86) => {
      const dx = x - _v.x, dy = y - _v.y, dz = z - _v.z, d = Math.hypot(dx, dy, dz);
      if (d > range || d < 0.01) return;
      const c = (dx * _v2.x + dy * _v2.y + dz * _v2.z) / d;
      const need = d < 1.2 ? 0.55 : cone;
      if (c < need) return;
      const s = c - d * 0.04;
      if (s <= bestS) return;
      // occlusion: snow & walls
      const sh = w.snow.raycast(_v.x, _v.y, _v.z, dx / d, dy / d, dz / d, d - 0.35);
      if (sh) return;
      const bh = w.colliders.raycast(_v.x, _v.y, _v.z, dx / d, dy / d, dz / d, d - 0.3, b => b.on && b.tag !== 'furn' && b !== own && b.tag !== 'tree' && b.tag !== 'floor');
      if (bh.box) return;
      bestS = s; best = mk;
    };
    // world items
    for (const it of this.items.values()) consider(it.x, it.y + 0.1, it.z, 2.4, () => this.itemFocus(it), null, 0.9);
    for (const d of w.doors) consider(d.x, 1.2, d.z, 2.4, () => ({ key: 'door' + d.id, pos: d, text: d.open ? 'Close door' : 'Open door', act: () => this.doEv({ e: 'door', id: d.id, open: !d.open }) }), d.collider, 0.8);
    for (const c of w.containers) if (!c.searched) consider(c.x, c.y, c.z, 2.5, () => ({ key: 'c' + c.id, pos: c, text: `Search ${c.label}`, sub: c.kind === 'woodpile' ? 'Firewood!' : '', hold: 1.0, holdAnim: 'search', act: () => this.search(c) }));
    for (const f of w.fires) consider(f.x, f.y + 0.35, f.z, f.kind === 'bonfire' ? 3.6 : 2.6, () => this.fireFocus(f), null, 0.8);
    if (w.radio) consider(w.radio.x, w.radio.y, w.radio.z, 2.6, () => this.radioFocus());
    for (const b of this.bots) {
      if (b.state === 'evac') continue;
      if (b.state === 'trapped') consider(b.pos.x, b.pos.y + 1.0, b.pos.z, 2.8, () => ({ key: b.id, pos: b.pos, text: `Rescue ${b.name}`, sub: 'Free your crewmate!', hold: 0.7, act: () => this.doEv({ e: 'rescue', bot: b.idx, by: this.myId() }) }));
      else if (b.frozen) consider(b.pos.x, b.pos.y + 1.0, b.pos.z, 2.6, () => ({ key: b.id, pos: b.pos, text: `Thaw ${b.name}`, sub: 'Chip the ice away!', hold: 2.2, act: () => this.doEv({ e: 'thaw', target: b.id }) }));
      else consider(b.pos.x, b.pos.y + 1.0, b.pos.z, 2.6, () => this.botFocus(b));
    }
    for (const r of this.remotes.values()) if (r.frozen && !r.evac) consider(r.pos.x, r.pos.y + 0.9, r.pos.z, 2.6, () => ({ key: r.id, pos: r.pos, text: `Thaw ${r.name}`, sub: 'Chip the ice away!', hold: 2.2, act: () => this.doEv({ e: 'thaw', target: r.id }) }));
    if (this.heli.state === 'hover') { const L = this.ladderPos(); if (Math.hypot(L.x - P.pos.x, L.z - P.pos.z) < 1.8 && Math.abs(L.y - P.pos.y) < 2.5) return { key: 'ladder', pos: L.clone(), text: 'Climb aboard!', sub: 'Escape the village', act: () => this.board() }; consider(L.x, L.y + 0.8, L.z, 3.2, () => ({ key: 'ladder', pos: L, text: 'Climb aboard!', sub: 'Escape the village', act: () => this.board() }), null, 0.6); }
    return best ? best() : null;
  }
  itemFocus(it) {
    const def = ITEMS[it.id];
    return { key: 'it' + it.uid, pos: it, text: `Pick up ${def.name}`, sub: this.player.canTake(it.id) ? def.desc : 'Pockets full! (G to drop)', act: () => this.tryTake(it) };
  }
  fireFocus(f) {
    const P = this.player;
    const name = f.kind === 'stove' ? 'Stove' : f.kind === 'beacon' ? 'Signal Beacon' : f.kind === 'bonfire' ? 'Bonfire' : f.kind === 'flare' ? 'Flare' : 'Fire Pit';
    let text, act, sub = '';
    if (f.lit) {
      sub = `Burning · ${fmtTime(f.fuel)} left`;
      if (P.has('wood') && f.kind !== 'flare') { text = `Add firewood to ${name}`; act = () => this.fuelFire(f); }
      else { text = `${name} (warm up here)`; act = () => { }; }
    } else {
      const buried = this.world.snow.solid(f.x, f.y + 0.35, f.z);
      if (buried) { text = `${name} is buried`; sub = 'Dig it out first'; act = () => { }; }
      else if (f.fuel <= 0 && !P.has('wood') && !(f.kind === 'beacon' && P.has('flare'))) { text = `${name}: needs Firewood`; sub = 'Search woodpiles & crates'; act = () => this.lightFire(f); }
      else if (!P.hasIgniter()) { text = `${name}: needs a fire starter`; sub = 'Matches, Flare or Blowtorch'; act = () => this.lightFire(f); }
      else { text = `Light the ${name}`; act = () => this.lightFire(f); }
    }
    return { key: 'f' + f.id, pos: f, fire: f, text, sub, act };
  }
  radioFocus() {
    const T = this.team, P = this.player;
    if (T.called) return { key: 'radio', pos: this.world.radio, text: 'Radio: rescue is on the way!', sub: 'Get to the helipad', act: () => { } };
    if (!T.installed) {
      const miss = Object.keys(T.parts).filter(k => !T.parts[k]);
      if (miss.length) return { key: 'radio', pos: this.world.radio, text: 'Broken radio', sub: 'Missing: ' + miss.map(m => PART_NAMES[m]).join(', '), act: () => { Audio.play('error'); } };
      return { key: 'radio', pos: this.world.radio, text: 'Repair the radio', sub: 'Install all 3 parts', hold: 2.0, holdAnim: 'search', act: () => this.doEv({ e: 'install' }) };
    }
    return { key: 'radio', pos: this.world.radio, text: 'Use the radio', sub: 'Tune the rescue frequency', act: () => this.app.menus.openRadio(this) };
  }
  botFocus(b) {
    const P = this.player, it = P.selItem;
    if (it && ['food', 'drink', 'warm'].includes(ITEMS[it.id].kind)) return { key: b.id, pos: b.pos, text: `Give ${ITEMS[it.id].name} to ${b.name}`, sub: `Hunger ${Math.round(b.hunger)}% · Warmth ${Math.round(b.warmth)}%`, act: () => this.giveOrDrop() };
    return { key: b.id, pos: b.pos, text: b.state === 'stay' ? `Tell ${b.name} to follow` : `Tell ${b.name} to wait here`, sub: `Warmth ${Math.round(b.warmth)}% · Hunger ${Math.round(b.hunger)}%`, act: () => this.doEv({ e: 'botcmd', bot: b.idx, stay: b.state !== 'stay', by: this.myId() }) };
  }
  crewCommand() {
    const following = this.bots.filter(b => b.state === 'follow' || b.state === 'stay');
    if (!following.length) { this.hud.toast('No crewmates with you yet'); return; }
    const stay = following.some(b => b.state === 'follow');
    for (const b of following) this.doEv({ e: 'botcmd', bot: b.idx, stay, by: this.myId() });
  }
  giveOrDrop() {
    const P = this.player, it = P.selItem;
    if (!it) { this.hud.toast('Select an item first (2-4)'); return; }
    const f = this.focus;
    if (f && f.key && f.key.startsWith('bot')) {
      const b = this.bots.find(b => b.id === f.key);
      if (b && ['food', 'drink', 'warm'].includes(ITEMS[it.id].kind)) { P.consume(it.id); this.doEv({ e: 'feed', bot: b.idx, item: it.id }); this.hud.toast(`Shared ${ITEMS[it.id].name} with ${b.name}`, it.id, 'green'); return; }
    }
    // give to a teammate in front of you
    P.eye(_v); P.dir(_v2);
    for (const r of this.remotes.values()) {
      const t = rayPoint(_v, _v2, r.pos.x, r.pos.y + 0.9, r.pos.z);
      if (t.d < 0.8 && t.t < 3) { const uses = it.uses; P.consume(it.id); this.net.send({ t: 'ev', ev: { e: 'give', to: r.id, item: it.id, uses, from: this.name } }); this.hud.toast(`Gave ${ITEMS[it.id].name} to ${r.name}`, it.id, 'green'); Audio.play('pickup'); return; }
    }
    // drop
    const uid = this.myId() + ':' + Math.random().toString(36).slice(2, 7);
    const uses = it.uses; P.consume(it.id);
    this.doEv({ e: 'drop', uid, id: it.id, uses, x: _v.x + _v2.x * 0.6, y: _v.y - 0.3, z: _v.z + _v2.z * 0.6, vx: _v2.x * 2.5, vy: 2, vz: _v2.z * 2.5 });
    Audio.play('click');
  }
  search(c) {
    const P = this.player;
    const rng = new RNG(hashStr(this.seed + ':' + c.id));
    let list = [];
    if (c.special) {
      const [k, v] = c.special.split(':');
      list.push(k === 'part' ? v : 'clue');
      if (rng.chance(0.5)) list.push(...rollLoot(c.kind, rng).slice(0, 1));
    } else list = rollLoot(c.kind === 'starter' ? 'starter' : c.kind, rng);
    if (c.kind === 'starter') { list = ['matches', 'chips', 'wood']; }
    const nose = Profile.perkLevel('nose');
    if (nose && Math.random() < nose * 0.1 && c.kind !== 'woodpile') list.push(...rollLoot(c.kind, new RNG(Math.random() * 1e9 | 0)).slice(0, 1));
    const items = list.map((id, i) => [c.id + ':' + i + (id === 'clue' ? ':' + c.special : ''), id]);
    this.doEv({ e: 'search', cid: c.id, items });
    this.stats.searched++;
    if (!items.length) this.hud.toast(`${c.label}: nothing useful...`);
    Audio.play(items.some(([, id]) => ITEMS[id] && (ITEMS[id].rare || ITEMS[id].kind === 'key')) ? 'rare' : 'loot', c);
  }
  tryTake(it) {
    const P = this.player;
    if (!P.canTake(it.id)) { this.hud.toast('Pockets full! Drop something (G) or use it', null); Audio.play('error'); return false; }
    this.doEv({ e: 'take', uid: it.uid, by: this.myId() });
    this.receive(it.id, it.uses, it.special);
    return true;
  }
  receive(id, uses, special) {
    const P = this.player, def = ITEMS[id];
    const r = P.give(id, { uses });
    if (def.kind === 'key') {
      if (def.part) this.doEv({ e: 'part', part: id });
      else if (id === 'clue') { const i = +(special || 'clue:0').split(':').pop(); this.doEv({ e: 'clue', i }); }
      return;
    }
    if (r === 'bag') { this.hud.toast(`+${def.value} Loot: ${def.name}`, id, 'gold'); Audio.play('coin'); if (Math.random() < 0.35) this.botQuip('loot'); if (id === 'duck') Audio.play('squeak'); }
    else if (r === 'gear') { this.hud.toast(`Equipped: ${def.name}`, id, 'blue'); Audio.play('rare'); }
    else { this.hud.toast(`+ ${def.name}`, id); Audio.play('pickup'); }
  }
  botQuip(key) { const fol = this.bots.filter(b => b.state === 'follow' && !b.frozen); if (fol.length) pick(fol).say(key, true); }
  board() {
    if (this.evacuated) return;
    this.doEv({ e: 'board', id: this.myId() });
    this.evacuated = true; this.player.compassUp = false;
    Audio.play('cheer'); this.hud.showCard('YOU\'RE SAFE!', 'Waiting for the rest of the crew...', 3);
    this.app.sdk.happytime();
  }
  myId() { return this.net && this.net.active ? this.net.id : 'local'; }

  // ---------------------------------------------------------------- events (local + network)
  doEv(ev) {
    this.applyEv(ev, false);
    if (this.net && this.net.active) this.net.send({ t: 'ev', ev });
  }
  applyEv(ev, remote) {
    const w = this.world, T = this.team;
    switch (ev.e) {
      case 'door': { const d = w.doors[ev.id]; d.open = ev.open; d.collider.on = !ev.open; Audio.play('door', d); break; }
      case 'search': {
        const c = w.containers[ev.cid]; if (c.searched && remote) break; c.searched = true;
        ev.items.forEach(([uid, id], i) => {
          const a = (i / Math.max(1, ev.items.length)) * Math.PI * 2 + Math.random();
          const special = uid.includes(':clue:') ? uid.split(':').slice(-2).join(':') : null;
          this.spawnItem(uid, id, c.x, c.y + 0.2, c.z, Math.cos(a) * 1.4, 3.2, Math.sin(a) * 1.4, undefined, special);
        });
        this.fx.sparkle(c.x, c.y, c.z, 12, [1, 1, 0.8]);
        break;
      }
      case 'take': { const it = this.items.get(ev.uid); if (it) this.removeItem(it); break; }
      case 'drop': { this.spawnItem(ev.uid, ev.id, ev.x, ev.y, ev.z, ev.vx, ev.vy, ev.vz, ev.uses); const it = this.items.get(ev.uid); if (it) it.dropped = true; break; }
      case 'fire': {
        const f = w.fires[ev.id]; if (!f) break;
        f.fuel = ev.fuel; f.lit = ev.lit && f.fuel > 0; this.fx.syncFire(f);
        break;
      }
      case 'newfire': {
        if (w.fires[ev.id]) break;
        const f = { id: ev.id, kind: ev.kind, x: ev.x, y: ev.y, z: ev.z, scale: 1, fuel: ev.fuel, lit: !!ev.lit, radius: ev.kind === 'flare' ? 3.5 : 4.5, fx: null };
        w.fires[ev.id] = f;
        if (ev.kind === 'camp') { // little log & stone ring
          const g = new THREE.Group();
          const stone = new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: 0.9 }), log = new THREE.MeshStandardMaterial({ color: 0x6e4325, roughness: 0.9 });
          for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), stone); s.position.set(Math.cos(a) * 0.48, 0.06, Math.sin(a) * 0.48); s.castShadow = true; g.add(s); }
          for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.75, 7), log); l.rotation.set(Math.PI / 2, 0, i * 2.1); l.position.y = 0.12; l.rotation.x = Math.PI / 2 - 0.25; l.castShadow = true; g.add(l); }
          g.position.set(f.x, f.y, f.z); this.scene.add(g);
        } else if (ev.kind === 'flare') {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xff3b1f, emissive: 0xff3b1f, emissiveIntensity: 0.6 }));
          m.position.set(f.x, f.y + 0.15, f.z); this.scene.add(m); f.mesh = m;
        }
        this.fx.syncFire(f);
        break;
      }
      case 'part': if (!T.parts[ev.part]) { T.parts[ev.part] = true; this.hud.toast(`Found the ${PART_NAMES[ev.part]}!`, ev.part, 'gold'); this.hud.showCard('RADIO PART FOUND!', `${PART_NAMES[ev.part]} (${Object.values(T.parts).filter(Boolean).length}/3)`, 2.6); Audio.play('objective'); this.botQuip('loot'); } break;
      case 'clue': if (!T.clues[ev.i]) { T.clues[ev.i] = true; Profile.data.stats.clues++; Audio.play('objective'); this.app.menus.showClue(this, ev.i); if (T.clues.every(Boolean)) this.unlockAch('detective'); } break;
      case 'install': if (!T.installed) { T.installed = true; Audio.play('radio', w.radio); this.hud.showCard('RADIO REPAIRED!', 'Now tune in the rescue frequency', 3); } break;
      case 'call': if (!T.called) {
        T.called = true; this.heli.state = 'incoming'; this.heli.eta = ev.eta || HELI_ETA;
        Audio.play('radio'); Audio.play('objective');
        this.hud.showCard('RESCUE IS COMING!', 'Clear the helipad & light the 4 beacons!', 4);
        this.botQuip('heli');
      } break;
      case 'rescue': {
        const b = this.bots[ev.bot]; if (!b || b.state !== 'trapped') break;
        b.rescue(ev.by === this.myId() ? 'local' : ev.by);
        this.stats.rescued++; Profile.data.stats.rescued++;
        this.hud.toast(`${b.name} joined the crew!`, null, 'green');
        this.hud.showCard(`${b.name.toUpperCase()} RESCUED!`, b.def.title, 2.4);
        break;
      }
      case 'thaw': {
        if (ev.target === this.myId()) { this.unfreezeLocal(45); this.hud.toast('A friend thawed you out!', null, 'green'); }
        const b = this.bots.find(b => b.id === ev.target); if (b && b.frozen) b.thaw();
        const r = this.remotes.get(ev.target); if (r) { r.frozen = false; Audio.play('thaw', r.pos); }
        break;
      }
      case 'freeze': { const r = this.remotes.get(ev.id); if (r) { r.frozen = true; Audio.play('freeze', r.pos); this.hud.toast(`${r.name} froze solid! Thaw them (hold E)`, null, 'blue'); } break; }
      case 'botcmd': { const b = this.bots[ev.bot]; if (!b || b.state === 'trapped') break; b.state = ev.stay ? 'stay' : 'follow'; if (!ev.stay) b.leader = ev.by === this.myId() ? 'local' : ev.by; b.say(ev.stay ? 'stay' : 'follow', true); break; }
      case 'feed': { const b = this.bots[ev.bot]; if (b) b.feed(ev.item); break; }
      case 'toast': {
        if (ev.target === this.myId()) { this.player.warmth = 100; this.hud.showCard('🔥 TOASTY! 🔥', 'A friend warmed you with a blowtorch', 2); if (this.player.frozen) this.unfreezeLocal(100); }
        const b = this.bots.find(b => b.id === ev.target); if (b) b.toast();
        const r = this.remotes.get(ev.target); if (r) { r.toastT = 2.2; r.frozen = false; }
        break;
      }
      case 'board': {
        if (!T.evac.includes(ev.id)) T.evac.push(ev.id);
        const r = this.remotes.get(ev.id); if (r) { r.evac = true; r.rig.root.visible = false; this.hud.toast(`${r.name} is aboard!`, null, 'green'); }
        break;
      }
      case 'botboard': { const b = this.bots[ev.bot]; if (b && b.state !== 'evac') { b.state = 'evac'; b.rig.root.visible = false; this.hud.toast(`${b.name} is aboard!`, null, 'green'); } break; }
      case 'give': if (ev.to === this.myId()) { this.receive(ev.item, ev.uses); this.hud.toast(`${ev.from} gave you ${ITEMS[ev.item].name}`, ev.item, 'green'); } break;
      case 'chat': { const r = this.remotes.get(ev.id); if (r && !this.app.sdk.settings.disableChat) { this.hud.say(r.id, ev.text, 3.5); Audio.voice(ev.text, r.pitch || 1, r.pos); } break; }
      case 'end': if (!this.over) this.finish(); break;
    }
  }

  // ---------------------------------------------------------------- items
  spawnItem(uid, id, x, y, z, vx = 0, vy = 0, vz = 0, uses, special = null) {
    if (this.items.has(uid) || !ITEMS[id]) return;
    const g = new THREE.Group();
    const m = itemModel(id); m.scale.setScalar(id === 'bigshovel' ? 0.6 : 1.6); g.add(m);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.itemGlowTex, color: ITEMS[id].kind === 'key' ? 0xffd23f : ITEMS[id].rare ? 0xc890ff : ITEMS[id].kind === 'valuable' ? 0xffe27a : 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(0.9, 0.9, 1); glow.position.y = 0.15; g.add(glow);
    g.position.set(x, y, z); this.scene.add(g);
    const it = { uid, id, x, y, z, vel: new THREE.Vector3(vx, vy, vz), g, glow, t: 0, uses, special, settled: false };
    this.items.set(uid, it);
  }
  removeItem(it) { this.scene.remove(it.g); it.g.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); this.items.delete(it.uid); }
  updateItems(dt) {
    const P = this.player, w = this.world;
    for (const it of this.items.values()) {
      it.t += dt;
      if (!it.settled) {
        const p = _v.set(it.x, it.y, it.z);
        const gr = moveCharacter(w, p, it.vel, dt, 0.12, 0.25);
        it.x = p.x; it.y = p.y; it.z = p.z;
        it.vel.x *= gr ? 0.85 : 0.99; it.vel.z *= gr ? 0.85 : 0.99; it.vel.y -= 12 * dt;
        if (gr && it.t > 0.3 && Math.hypot(it.vel.x, it.vel.z) < 0.2) it.settled = true;
      }
      it.g.position.set(it.x, it.y + 0.06 + Math.sin(it.t * 2.5) * 0.04, it.z);
      it.g.children[0].rotation.y = it.t * 1.2;
      it.glow.material.opacity = 0.35 + Math.sin(it.t * 4) * 0.15;
      // auto-collect key items, valuables & gear by walking over them
      const k = ITEMS[it.id].kind;
      if (it.t > 0.6 && !P.frozen && !this.evacuated && Math.hypot(it.x - P.pos.x, it.z - P.pos.z) < 0.9 && Math.abs(it.y - (P.pos.y + 0.4)) < 1.2) {
        if (['key', 'valuable', 'gear'].includes(k) || (it.t > 1.5 && P.canTake(it.id) && !it.dropped)) this.tryTake(it);
      }
    }
  }

  // ---------------------------------------------------------------- doors
  updateDoors(dt) {
    for (const d of this.world.doors) {
      const target = d.open ? 1.6 : 0;
      if (Math.abs(d.angle - target) > 0.001) { d.angle += (target - d.angle) * Math.min(1, dt * 7); d.pivot.rotation.y = d.baseRot + d.angle; }
    }
  }

  // ---------------------------------------------------------------- world simulation
  updateWorld(dt) {
    const w = this.world, T = this.team, host = this.isHost;
    // fires burn
    for (const f of w.fires) {
      if (!f.lit) continue;
      f.fuel -= dt * (f.kind === 'beacon' ? 0.5 : 1);
      if (f.fuel <= 0) { f.fuel = 0; f.lit = false; this.fx.syncFire(f); if (f.mesh) { this.scene.remove(f.mesh); f.mesh = null; } if (Math.hypot(f.x - this.player.pos.x, f.z - this.player.pos.z) < 12) this.hud.toast(f.kind === 'stove' ? 'The stove burned out' : 'A fire burned out'); }
    }
    if (!host) { this.updateHeliVisual(dt); return; }
    // fires slowly melt the snow around them (cozy caves)
    this.timers.melt -= dt;
    if (this.timers.melt < 0) {
      this.timers.melt = 2;
      for (const f of w.fires) if (f.lit && (f.kind === 'camp' || f.kind === 'pit' || f.kind === 'bonfire' || f.kind === 'beacon')) {
        f.meltR = Math.min(f.kind === 'bonfire' ? 3.6 : f.kind === 'beacon' ? 1.0 : 1.9, (f.meltR || 0.7) + 0.12);
        if (w.snow.solid(f.x, f.y + 0.8 + f.meltR * 0.5, f.z) || w.snow.solid(f.x + f.meltR, f.y + 0.5, f.z) || w.snow.solid(f.x, f.y + 0.5, f.z + f.meltR)) {
          this.snowOp('c', f.x, f.y + 0.7, f.z, f.meltR, true);
          this.fx.steam(f.x, f.y + 1.2, f.z, 3);
        }
      }
    }
    // time of day
    this.atm.time01 = Math.min(0.985, this.atm.time01 + dt * 0.88 / 1260);
    if (this.atm.time01 > 0.86 && !this.nightWarned) { this.nightWarned = true; this.hud.showCard('NIGHT FALLS', 'It\'s getting much colder. Stay near fires!', 3); this.unlockAch('nightowl'); }
    // weather cycle
    const W = this.weather;
    W.t += dt;
    if (W.phase === 'calm' && W.t > W.dur) { W.phase = 'warning'; W.t = 0; W.dur = 16; this.announce('storm-warn'); }
    else if (W.phase === 'warning' && W.t > W.dur) { W.phase = 'storm'; W.t = 0; W.dur = 42 + Math.random() * 22; this.announce('storm'); }
    else if (W.phase === 'storm' && W.t > W.dur) { W.phase = 'calm'; W.t = 0; W.dur = 120 + Math.random() * 70; this.announce('calm'); }
    const target = W.phase === 'storm' ? (W.t < 6 ? W.t / 6 : W.t > W.dur - 8 ? (W.dur - W.t) / 8 : 1) : W.phase === 'warning' ? 0.25 : 0.06;
    W.storm = target;
    this.atm.storm = damp(this.atm.storm, W.storm, 2, dt);
    // blizzard refills open trenches
    if (W.phase === 'storm' && W.t > 5) {
      this.timers.refill -= dt;
      if (this.timers.refill < 0 && this.opsLog.length > 5) {
        this.timers.refill = 1.2;
        const L = this.opsLog, nOps = L.length / 5;
        for (let tries = 0; tries < 6; tries++) {
          const i = (nOps - 1 - Math.floor(Math.random() * Math.min(nOps, 400))) * 5;
          if (L[i] !== 0) continue;
          const x = L[i + 1], y = L[i + 2], z = L[i + 3];
          if (y < 1.2) continue;
          if (w.snow.coverAbove(x, y, z) > 0.2 || this.insideBuilding(x, y, z)) continue;
          // never bury someone standing there
          if (Math.hypot(x - this.player.pos.x, z - this.player.pos.z) < 2.5) continue;
          if ([...this.remotes.values()].some(r => Math.hypot(x - r.pos.x, z - r.pos.z) < 2.5)) continue;
          if (this.bots.some(b => Math.hypot(x - b.pos.x, z - b.pos.z) < 2)) continue;
          this.snowOp('a', x, y - 0.55, z, 0.42, true);
          break;
        }
      }
    }
    // helipad clearance
    this.timers.pad -= dt;
    if (this.timers.pad < 0) {
      this.timers.pad = 0.7;
      const hp = w.helipad, s = hp.size / 2 - 0.4; let n = 0, clear = 0;
      for (let x = -s; x <= s; x += 0.5) for (let z = -s; z <= s; z += 0.5) { n++; if (!w.snow.solid(hp.x + x, hp.topY + 0.3, hp.z + z)) clear++; }
      const prev = T.padClear; T.padClear = clear / n;
      if (prev < 0.8 && T.padClear >= 0.8 && T.called) { this.hud.toast('Helipad cleared!', null, 'green'); Audio.play('objective'); }
    }
    this.updateHeli(dt);
  }
  announce(kind) {
    if (kind === 'storm-warn') { this.hud.showCard('BLIZZARD INCOMING!', 'Get inside or dig in — find a fire!', 3.5); Audio.play('warning'); this.botQuip('storm'); }
    if (kind === 'storm') { this.hud.toast('The blizzard hits! It\'s freezing out there', null, 'blue'); }
    if (kind === 'calm') { this.hud.toast('The blizzard has passed', null, 'green'); }
    if (this.net && this.net.active && this.net.isHost) this.net.send({ t: 'ann', k: kind });
  }
  beaconsLit() { return this.world.helipad.beacons.filter(id => this.world.fires[id].lit).length; }
  ladderPos() { const hp = this.world.helipad; return _v3.set(hp.x + 1.2, hp.topY, hp.z + 0.4); }
  updateHeli(dt) {
    const H = this.heli, T = this.team, hp = this.world.helipad;
    if (H.state === 'none') return;
    H.t += dt;
    if (H.state === 'incoming') {
      H.eta -= dt;
      if (H.eta <= 0) { H.state = 'circling'; H.t = 0; H.mesh.visible = true; H.pos.set(hp.x, 40, hp.z - 120); this.heliStateChanged('circling'); }
    } else if (H.state === 'circling') {
      const a = H.t * 0.25;
      const tgt = _v.set(hp.x + Math.cos(a) * 26, 30, hp.z + 30 + Math.sin(a) * 26);
      H.pos.lerp(tgt, Math.min(1, dt * 0.6));
      if (this.padReady() && H.t > 4) { H.state = 'landing'; H.t = 0; this.heliStateChanged('landing'); }
      else if (Math.floor(H.t) % 20 === 0 && Math.floor(H.t - dt) % 20 !== 0) this.hud.toast(`Pilot: "Can't land! Pad ${Math.round(T.padClear * 100)}% clear, ${this.beaconsLit()}/4 beacons lit!"`, null, 'blue');
    } else if (H.state === 'landing') {
      const tgt = _v.set(hp.x, hp.topY + 6.2, hp.z);
      H.pos.lerp(tgt, Math.min(1, dt * 0.9));
      if (H.pos.distanceTo(tgt) < 0.6) { H.state = 'hover'; H.t = 0; H.mesh.userData.ladder.visible = true; this.heliStateChanged('hover'); }
    } else if (H.state === 'hover') {
      H.pos.set(hp.x + Math.sin(H.t * 0.8) * 0.15, hp.topY + 6.2 + Math.sin(H.t * 1.3) * 0.12, hp.z);
      // crew bots walk to the ladder & board
      for (const b of this.bots) {
        if (b.state === 'follow' || b.state === 'stay' || b.state === 'warmup' || b.state === 'evacuating') {
          if (b.frozen) continue;
          const L = this.ladderPos();
          if (b.pos.distanceTo(this.player.pos) < 45 || b.state === 'evacuating') { b.state = 'evacuating'; b.evacTarget = L.clone(); }
          if (Math.hypot(b.pos.x - L.x, b.pos.z - L.z) < 1.6 && Math.abs(b.pos.y - L.y) < 2) this.doEv({ e: 'botboard', bot: b.idx });
        }
      }
      // leave when every player is aboard and nearby crew boarded (or after a while)
      const players = 1 + this.remotes.size;
      const aboard = T.evac.length;
      const crewWaiting = this.bots.some(b => b.state === 'evacuating' && !b.frozen);
      if ((aboard >= players && (!crewWaiting || H.waitT > 20)) || H.t > 240) { H.state = 'leaving'; H.t = 0; this.heliStateChanged('leaving'); }
      if (aboard >= players) H.waitT = (H.waitT || 0) + dt;
      if (aboard > 0 && aboard < players && H.t > 60 && !H.warned) { H.warned = true; this.hud.toast('Pilot: "Leaving in 60 seconds!"', null, 'blue'); }
      if (aboard > 0 && H.t > 120) { H.state = 'leaving'; H.t = 0; this.heliStateChanged('leaving'); }
    } else if (H.state === 'leaving') {
      H.pos.y += dt * (4 + H.t * 2); H.pos.z -= dt * (H.t * 6);
      if (H.t > 6 && !this.over) { this.doEv({ e: 'end' }); }
    }
    this.updateHeliVisual(dt);
  }
  heliStateChanged(st) {
    const H = this.heli;
    if (st === 'circling') { Audio.play('horn', H.pos); this.hud.showCard('THE HELICOPTER IS HERE!', this.padReady() ? 'Get to the helipad!' : 'Clear the pad & light the beacons so it can land!', 3.5); this.botQuip('heli'); }
    if (st === 'landing') this.hud.toast('The pilot sees the pad! Landing...', null, 'green');
    if (st === 'hover') { Audio.play('horn', H.pos); this.hud.showCard('CLIMB ABOARD!', 'Get to the ladder on the helipad', 3); }
    if (st === 'leaving') this.hud.showCard('LIFT OFF!', '', 2);
  }
  padReady() { return this.team.padClear >= 0.8 && this.beaconsLit() >= 4; }
  updateHeliVisual(dt) {
    const H = this.heli, m = H.mesh;
    if (H.state === 'none' || H.state === 'incoming') { m.visible = false; return; }
    m.visible = true;
    const prev = m.position.clone();
    m.position.copy(H.pos);
    const vx = H.pos.x - prev.x, vz = H.pos.z - prev.z;
    if (Math.hypot(vx, vz) > 0.01) H.yaw += angleDiff(H.yaw, Math.atan2(vx, vz)) * Math.min(1, dt * 2);
    m.rotation.set(Math.min(0.25, Math.hypot(vx, vz) / Math.max(dt, 1e-3) * 0.01), H.yaw, 0);
    m.userData.rotor.rotation.y += dt * 30; m.userData.tail.rotation.x += dt * 40;
    H.light.intensity = this.atm.time01 > 0.7 ? 60 : 20;
    if (H.state === 'hover' || H.state === 'landing') {
      // rotor wash: snow puffs on the pad
      const hp = this.world.helipad;
      if (Math.random() < dt * 25) { const a = Math.random() * 6.28, r = 2 + Math.random() * 5; this.fx.puff(hp.x + Math.cos(a) * r, hp.topY + 0.3, hp.z + Math.sin(a) * r, { vx: Math.cos(a) * 4, vy: 0.5, vz: Math.sin(a) * 4, life: 1, s0: 0.3, s1: 1.4, a: 0.6 }); }
      m.userData.ladder.visible = H.state === 'hover';
    }
  }
  heliCam(dt) {
    const H = this.heli, cam = this.camera;
    const t = this.realTime;
    _v.set(H.pos.x + 3.2, H.pos.y + 1.3, H.pos.z + 1.6);
    cam.position.lerp(_v, Math.min(1, dt * 3));
    _v2.set(this.world.helipad.x - 10 + Math.sin(t * 0.1) * 6, 0, this.world.helipad.z + 30);
    cam.lookAt(_v2);
  }

  // ---------------------------------------------------------------- freezing
  freezeLocal() {
    const P = this.player;
    P.frozen = true; P.frozenT = 0; P.compassUp = false;
    this.stats.frozen++; Profile.data.stats.frozen++;
    Audio.play('freeze');
    this.unlockAch('popsicle');
    if (this.net && this.net.active) this.net.send({ t: 'ev', ev: { e: 'freeze', id: this.myId() } });
    this.app.menus.openFrozen(this);
  }
  unfreezeLocal(warmth = 60) {
    const P = this.player; if (!P.frozen) return;
    P.frozen = false; P.health = Math.max(P.health, 50); P.warmth = Math.max(P.warmth, warmth); P.hunger = Math.max(P.hunger, 25);
    Audio.play('thaw'); this.app.menus.closeFrozen();
    this.fx.snowBurst(P.pos.x, P.pos.y + 1, P.pos.z, 0, 1, 0, 30, 1.2);
    if (this.net && this.net.active) this.net.send({ t: 'ev', ev: { e: 'thaw', target: this.myId() } });
  }
  respawnHideout() {
    const P = this.player, w = this.world;
    // lose one random pocket item
    const full = P.slots.map((s, i) => s ? i : -1).filter(i => i >= 0);
    if (full.length) { const i = full[Math.floor(Math.random() * full.length)]; this.hud.toast(`Dropped your ${ITEMS[P.slots[i].id].name} in the snow...`); P.slots[i] = null; }
    P.spawnAt(w.spawn.x, w.spawn.y + 0.05, w.spawn.z, w.spawn.yaw);
    this.unfreezeLocal(55);
    const st = w.fires[w.hideout.stove]; if (st && !st.lit) this.doEv({ e: 'fire', id: st.id, lit: true, fuel: 90 });
  }

  // ---------------------------------------------------------------- HUD
  goalTarget() {
    const w = this.world, T = this.team, P = this.player;
    if (this.pin) return this.pin;
    if (this.heli.state === 'hover' || this.heli.state === 'landing' || this.heli.state === 'circling' || T.called) return w.helipad;
    if (!this.leftHideout) { const d = w.doors[w.hideout.door]; return { x: d.x + (d.x - w.hideout.x) * 0.5, z: d.z + (d.z - w.hideout.z) * 0.5 }; }
    if (Object.values(T.parts).every(Boolean)) return w.radio;
    const spots = this.knownSpots().filter(s => s.kind === 'part');
    if (spots.length) return spots.reduce((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) < Math.hypot(b.x - P.pos.x, b.z - P.pos.z) ? a : b);
    // nearest building with something left to search
    let best = null, bd = 1e9;
    for (const b of w.buildings) {
      if (b.type === 'hideout') continue;
      if (!w.containers.some(c => c.building === b.id && !c.searched)) continue;
      const d = Math.hypot(b.x - P.pos.x, b.z - P.pos.z) * (this.discovered.has(b.id) ? 1.3 : 1);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  goalAngle() {
    const g = this.goalTarget(); if (!g) return null;
    const P = this.player;
    const a = Math.atan2(-(g.x - P.pos.x), -(g.z - P.pos.z)); // yaw that faces the target
    return angleDiff(P.yaw, a); // relative bearing: + means target is to the left
  }
  knownSpots() {
    const out = [], w = this.world, T = this.team;
    const parts = ['antenna', 'battery', 'crystal'];
    T.clues.forEach((c, i) => {
      if (!c) return; const p = parts[i]; if (T.parts[p]) return;
      const cont = w.containers.find(c => c.special === 'part:' + p); if (!cont) return;
      const b = w.buildings[cont.building]; out.push({ x: b.x, z: b.z, icon: '!', kind: 'part' });
    });
    return out;
  }
  clueText(i) {
    const w = this.world, f = w.frequency, parts = ['antenna', 'battery', 'crystal'];
    const cont = w.containers.find(c => c.special === 'part:' + parts[i]);
    const bname = cont ? w.buildings[cont.building].display : 'somewhere';
    if (i === 0) return { title: 'Ranger\'s Notebook, page 12', body: `"Emergency rescue channel starts with <b>${f[0]}${f[1]}</b>...<br>Lent the spare RADIO ANTENNA to the folks at the <b>${bname}</b>. Must get it back!"` };
    if (i === 1) return { title: 'Crumpled Receipt', body: `"1x RADIO BATTERY — left charging at the <b>${bname}</b>.<br>Scribbled on the back: <i>third number is</i> <b>${f[2]}</b>"` };
    return { title: 'Postcard from Aunt Gertrude', body: `"Dearest Ranger! The weather is ghastly. P.S. the last digit you asked about is <b>${f[3]}</b>! P.P.S. I hid your TUNING CRYSTAL in the <b>${bname}</b> for safekeeping."` };
  }
  freqHint() { const f = this.world.frequency, c = this.team.clues; return `${c[0] ? f[0] : '?'}${c[0] ? f[1] : '?'}${c[1] ? f[2] : '?'}.${c[2] ? f[3] : '?'}`; }
  lootValue() { return this.player.lootBag.reduce((a, id) => a + ITEMS[id].value, 0); }
  updateHUD(dt) {
    const H = this.hud, P = this.player, T = this.team, w = this.world;
    H.setBars(P);
    H.setHotbar(P);
    const buffs = [];
    if (P.buffWarm > 0) buffs.push('🔥 ' + Math.ceil(P.buffWarm) + 's');
    if (P.fireBreath > 0) buffs.push('🌶️ ' + Math.ceil(P.fireBreath) + 's');
    for (const g of P.gear) if (g !== 'bigshovel') buffs.push({ scarf: '🧣', earmuffs: '🎧', socks: '🧦', backpack: '🎒' }[g] || '');
    if (this.env && this.env.stoveRoom) buffs.push('🏠 cozy');
    H.setBuffs(buffs);
    const f = this.focus;
    H.setPrompt(f && !P.frozen && !this.evacuated ? { key: 'E', text: f.text, sub: f.sub, progress: this.hold.target === f.key ? this.hold.t : 0 } : null);
    // objectives
    const nParts = Object.values(T.parts).filter(Boolean).length, nClues = T.clues.filter(Boolean).length, nCrew = this.bots.filter(b => b.state !== 'trapped').length;
    const lit = this.beaconsLit();
    const list = [];
    list.push({ text: 'Dig your way out of the hideout', done: this.leftHideout });
    list.push({ text: 'Find the clue notes', prog: ` ${nClues}/3`, done: nClues === 3 });
    list.push({ text: 'Find the radio parts', prog: ` ${nParts}/3`, done: nParts === 3 });
    list.push({ text: 'Repair the radio at the Ranger Station', done: T.installed });
    list.push({ text: `Call for rescue on ${this.freqHint()} MHz`, done: T.called });
    list.push({ text: 'Clear the snow off the helipad', prog: ` ${Math.round(T.padClear * 100)}%`, done: T.padClear >= 0.8 });
    list.push({ text: 'Light the 4 signal beacons', prog: ` ${lit}/4`, done: lit >= 4 });
    if (T.called) list.push({ text: 'Climb aboard the helicopter!', done: this.evacuated });
    list.push({ text: 'Rescue your crew', prog: ` ${nCrew}/${this.bots.length}`, done: nCrew === this.bots.length, opt: true });
    const cur = list.find(o => !o.done && !o.opt); if (cur) cur.cur = true;
    H.setObjectives(this.caseNo, this.caseTitle, list);
    // top
    const top = [];
    if (this.heli.state === 'incoming') top.push({ text: `🚁 RESCUE ETA ${fmtTime(this.heli.eta)}`, cls: 'eta' });
    else if (this.heli.state === 'circling') top.push({ text: '🚁 Helicopter circling — needs a clear, lit pad!', cls: 'warn' });
    else if (this.heli.state === 'hover') top.push({ text: '🚁 Helicopter waiting at the helipad!', cls: 'good' });
    if (this.weather.phase === 'warning') top.push({ text: '⚠ BLIZZARD INCOMING', cls: 'warn' });
    else if (this.weather.phase === 'storm') top.push({ text: '❄ BLIZZARD', cls: 'warn' });
    top.push({ text: '⏱ ' + fmtTime(this.time) });
    H.setTop(top);
    H.setLoot(this.lootValue());
    const tod = this.atm.time01;
    H.setWeather(tod < 0.2 ? '🌅 Dawn' : tod < 0.7 ? '☀ Day' : tod < 0.86 ? '🌇 Dusk' : '🌙 Night');
    H.setCrew(this.bots.map(b => ({ portrait: b.portrait, state: b.state === 'trapped' ? 'missing' : b.frozen ? 'frozen' : 'ok', warmth: b.warmth })));
    // overlays
    const coldness = 1 - P.warmth / 100;
    const ex = this.env ? this.env.exposure : 0;
    H.setOverlays({ frost: P.frozen ? 1 : smoothstep(0.45, 1, coldness) * 0.95, whiteout: this.atm.storm * ex * 0.75, warm: this.env ? Math.min(0.55, this.env.fireWarm / 12 + (this.env.stoveRoom ? 0.15 : 0)) : 0 });
    // tags: crew + remote players
    const tags = [];
    for (const b of this.bots) { if (b.state === 'evac') continue; tags.push({ id: b.id, x: b.pos.x, y: b.pos.y + 1.95, z: b.pos.z, name: b.name, sub: b.state === 'trapped' ? (b.heard ? 'HELP!' : '') : b.frozen ? 'FROZEN!' : b.state === 'stay' ? 'waiting' : '', warmth: b.state === 'trapped' ? null : b.warmth, range: b.state === 'trapped' ? 14 : 40, color: b.state === 'trapped' ? '#ffd23f' : null }); }
    for (const r of this.remotes.values()) if (!r.evac) tags.push({ id: r.id, x: r.pos.x, y: r.pos.y + 1.95, z: r.pos.z, name: r.name, sub: r.frozen ? 'FROZEN!' : '', warmth: r.warmth, range: 80, color: '#9fe1ff' });
    if (this.heli.state === 'hover') { const L = this.ladderPos(); tags.push({ id: 'ladder', x: L.x, y: L.y + 2.2, z: L.z, name: '⬆ LADDER', range: 120, color: '#ffd23f' }); }
    H.updateTags(this.camera, tags, innerWidth, innerHeight);
    const anchors = new Map();
    for (const b of this.bots) anchors.set(b.id, { x: b.pos.x, y: b.pos.y + 2.35, z: b.pos.z });
    for (const r of this.remotes.values()) anchors.set(r.id, { x: r.pos.x, y: r.pos.y + 2.35, z: r.pos.z });
    H.updateBubbles(this.camera, anchors, innerWidth, innerHeight);
    // tutorial hints
    if (this.tut) this.tut.update(dt);
  }
  unlockAch(id) { const a = Profile.unlock(id); if (a) { this.hud.toast(`🏆 ${a.name} (+${a.reward})`, null, 'gold'); Audio.play('achieve'); } }
  toggleMap(on = !this.map.open) { this.map.show(on); if (on) { this.timers.map = 0; Audio.play('click'); } }

  // ---------------------------------------------------------------- finish
  finish() {
    if (this.over) return;
    this.over = true;
    const T = this.team, P = this.player;
    const escaped = this.evacuated;
    const crew = this.bots.filter(b => b.state === 'evac').length;
    const loot = escaped ? this.lootValue() : 0;
    const clues = T.clues.filter(Boolean).length;
    const stars = (escaped ? 1 : 0) + (crew === this.bots.length ? 1 : 0) + (this.time < 15 * 60 ? 1 : 0);
    const coins = Math.round((escaped ? 60 : 10) + loot + crew * 35 + clues * 15 + stars * 30 + Math.min(80, this.stats.dug / 8));
    const xp = Math.round(100 + crew * 50 + clues * 30 + stars * 60 + this.stats.dug / 3);
    const S = Profile.data.stats; S.runs++;
    if (escaped) { S.escapes++; S.loot += loot; if (!S.bestTime || this.time < S.bestTime) S.bestTime = this.time; this.unlockAch('first_escape'); if (crew === this.bots.length) this.unlockAch('full_crew'); if (loot >= 200) this.unlockAch('hoarder'); if (this.time < 12 * 60) this.unlockAch('speedrun'); if (P.lootBag.includes('gnome')) this.unlockAch('gnome'); if (this.remotes.size > 0) this.unlockAch('coop'); }
    for (const a of Profile.checkStatAchievements()) this.hud.toast(`🏆 ${a.name} (+${a.reward})`, null, 'gold');
    Profile.save();
    this.result = { escaped, crew, crewTotal: this.bots.length, loot, clues, stars, coins, xp, time: this.time, dug: Math.round(this.stats.dug), fires: this.stats.fires, eaten: this.stats.eaten, lootItems: P.lootBag.slice() };
    Input.unlock();
    this.app.onGameOver(this, this.result);
  }

  // ---------------------------------------------------------------- remote players
  addRemote(id, name, charId) {
    if (this.remotes.has(id) || id === this.myId()) return;
    const def = getChar(charId);
    const rig = buildCharacter(def);
    const sh = shovelModel(false); sh.scale.setScalar(0.75); sh.rotation.set(Math.PI / 2 + 0.3, 0, 0); sh.position.set(0, -0.04, 0.02); rig.handR.add(sh);
    this.scene.add(rig.root);
    const r = { id, name, def, rig, pos: new THREE.Vector3(this.world.spawn.x, 0.2, this.world.spawn.z), target: new THREE.Vector3(), yaw: 0, tyaw: 0, action: 'idle', speed: 0, frozen: false, warmth: 100, evac: false, pitch: 0.8 + Math.random() * 0.5, toastT: 0, shovel: sh, seen: performance.now() };
    r.target.copy(r.pos);
    this.remotes.set(id, r);
    this.hud.toast(`${name} joined the crew!`, null, 'green');
    Audio.play('cheer');
  }
  removeRemote(id) { const r = this.remotes.get(id); if (!r) return; this.scene.remove(r.rig.root); r.rig.dispose(); this.remotes.delete(id); this.hud.toast(`${r.name} left`); }
  updateRemote(r, dt) {
    r.toastT = (r.toastT || 0) - dt;
    if (performance.now() - r.seen > 15000 && this.net && this.net.isHost) { // dropped without saying goodbye
      this.net.conns.delete(r.id); this.net.send({ t: 'leave', id: r.id }); this.removeRemote(r.id); return;
    }
    r.pos.lerp(r.target, Math.min(1, dt * 12));
    r.yaw += angleDiff(r.yaw, r.tyaw) * Math.min(1, dt * 12);
    r.rig.root.position.copy(r.pos); r.rig.root.rotation.y = r.yaw;
    r.rig.root.visible = !r.evac;
    r.rig.update(dt, { speed: r.speed, grounded: true, action: r.frozen ? 'frozen' : r.toastT > 0 ? 'toasted' : r.action, cold: 1 - r.warmth / 100, holding: true });
  }

  // ---------------------------------------------------------------- network
  setupNet() {
    const net = this.net;
    net.on('msg', (m, from) => this.onNet(m, from));
    net.on('leave', ({ id }) => { this.removeRemote(id); if (net.isHost) net.send({ t: 'leave', id }); });
    net.on('hostLost', () => { this.hud.showCard('HOST LEFT', 'Continuing solo...', 3); net.close(); for (const id of [...this.remotes.keys()]) this.removeRemote(id); this.isHost = true; for (const b of this.bots) b.net = null; });
  }
  welcomeFor() {
    const w = this.world;
    return {
      seed: this.seed, ops: this.opsLog.slice(),
      ws: this.worldState(true),
      doors: w.doors.map(d => d.open ? 1 : 0),
      searched: w.containers.filter(c => c.searched).map(c => c.id),
      items: [...this.items.values()].map(it => [it.uid, it.id, it.x, it.y, it.z, it.uses || 0, it.special || '']),
      newfires: w.fires.filter(f => f.kind === 'camp' || f.kind === 'flare').map(f => ({ id: f.id, kind: f.kind, x: f.x, y: f.y, z: f.z, fuel: f.fuel, lit: f.lit })),
      bots: this.botState(),
      players: [{ id: 'host', name: this.name, char: this.charDef.id }, ...[...this.remotes.values()].map(r => ({ id: r.id, name: r.name, char: r.def.id }))],
    };
  }
  applyWelcome(wm) { // before meshing: replay snow ops
    const s = this.world.snow, o = wm.ops;
    for (let i = 0; i < o.length; i += 5) { if (o[i] === 0) s.carve(o[i + 1], o[i + 2], o[i + 3], o[i + 4]); else s.add(o[i + 1], o[i + 2], o[i + 3], o[i + 4]); }
    this.opsLog = o.slice();
    for (const nf of wm.newfires || []) this.applyEv({ e: 'newfire', ...nf }, true);
  }
  applyWelcomeState(wm) {
    const w = this.world;
    wm.doors.forEach((o, i) => { const d = w.doors[i]; d.open = !!o; d.collider.on = !o; d.angle = o ? 1.6 : 0; d.pivot.rotation.y = d.baseRot + d.angle; });
    for (const id of wm.searched) w.containers[id].searched = true;
    for (const [uid, id, x, y, z, uses, special] of wm.items) this.spawnItem(uid, id, x, y, z, 0, 0, 0, uses, special || null);
    this.applyWorldState(wm.ws);
    this.applyBotState(wm.bots);
    for (const p of wm.players) if (p.id !== this.net.id) this.addRemote(p.id, p.name, p.char);
  }
  worldState(full = false) {
    const w = this.world, H = this.heli;
    const ws = { tod: this.atm.time01, st: this.weather.storm, wp: this.weather.phase, h: [H.state, Math.round(H.eta), +H.pos.x.toFixed(2), +H.pos.y.toFixed(2), +H.pos.z.toFixed(2)], pad: this.team.padClear, team: { parts: this.team.parts, installed: this.team.installed, clues: this.team.clues, called: this.team.called, evac: this.team.evac }, fires: w.fires.map(f => f ? [f.lit ? 1 : 0, Math.round(f.fuel)] : [0, 0]), time: this.time };
    return ws;
  }
  applyWorldState(ws) {
    const w = this.world, H = this.heli, T = this.team;
    this.atm.time01 = ws.tod; this.weather.storm = ws.st; this.atm.storm = damp(this.atm.storm, ws.st, 2, 0.5);
    if (ws.wp !== this.weather.phase) this.weather.phase = ws.wp;
    const prevState = H.state;
    H.state = ws.h[0]; H.eta = ws.h[1]; H.pos.set(ws.h[2], ws.h[3], ws.h[4]);
    if (prevState !== H.state && prevState !== 'none') this.heliStateChanged(H.state);
    T.padClear = ws.pad;
    for (const k in ws.team.parts) if (ws.team.parts[k] && !T.parts[k]) this.applyEv({ e: 'part', part: k }, true);
    ws.team.clues.forEach((c, i) => { if (c && !T.clues[i]) { T.clues[i] = true; } });
    if (ws.team.installed) T.installed = true;
    if (ws.team.called && !T.called) this.applyEv({ e: 'call', eta: ws.h[1] }, true);
    T.evac = ws.team.evac || T.evac;
    ws.fires.forEach(([lit, fuel], i) => { const f = w.fires[i]; if (!f) return; const was = f.lit; f.lit = !!lit; f.fuel = fuel; if (was !== f.lit) this.fx.syncFire(f); });
    if (ws.time > this.time) this.time = ws.time;
  }
  botState() { return this.bots.map(b => [b.state, +b.pos.x.toFixed(2), +b.pos.y.toFixed(2), +b.pos.z.toFixed(2), +b.yaw.toFixed(2), +b.speed.toFixed(1), ACT.indexOf(b.actionT > 0 ? b.action : (b.speed < 0.3 && this.envAt(b.pos.x, b.pos.y, b.pos.z).fireWarm > 0.5 ? 'warm' : 'idle')), Math.round(b.warmth), b.frozen ? 1 : 0, Math.round(b.hunger)]); }
  applyBotState(list) {
    list.forEach((s, i) => {
      const b = this.bots[i]; if (!b) return;
      if (!b.net) { b.net = { pos: new THREE.Vector3(s[1], s[2], s[3]), yaw: s[4], speed: 0, action: 'idle' }; b.pos.copy(b.net.pos); }
      const wasTrapped = b.state === 'trapped';
      b.state = s[0]; b.net.pos.set(s[1], s[2], s[3]); b.net.yaw = s[4]; b.net.speed = s[5]; b.net.action = ACT[s[6]] || 'idle'; b.warmth = s[7]; b.hunger = s[9];
      if (s[8] && !b.frozen) b.frozen = true; else if (!s[8] && b.frozen) b.frozen = false;
      if (wasTrapped && b.state !== 'trapped') { this.stats.rescued++; }
      b.rig.root.visible = b.state !== 'evac';
    });
  }
  netTick(dt) {
    const net = this.net, T = this.timers, P = this.player;
    T.netP -= dt;
    if (T.netP < 0) {
      T.netP = 1 / 12;
      const it = P.selItem;
      const action = P.frozen ? 'frozen' : this.vm.state.dig > 0 ? 'dig' : this.vm.state.use > 0 ? 'eat' : this.hold.t > 0 ? 'search' : (this.env && this.env.fireWarm > 1 && !P.moving) ? 'warm' : 'idle';
      const msg = { t: 'p', id: net.id, x: +P.pos.x.toFixed(2), y: +P.pos.y.toFixed(2), z: +P.pos.z.toFixed(2), yaw: +P.yaw.toFixed(2), s: +P.speed.toFixed(1), a: ACT.indexOf(action), f: P.frozen ? 1 : 0, w: Math.round(P.warmth), e: this.evacuated ? 1 : 0, h: it ? it.id : '' };
      net.send(msg);
    }
    if (net.isHost) {
      T.netBots -= dt;
      if (T.netBots < 0) { T.netBots = 1 / 8; net.send({ t: 'bots', b: this.botState() }); }
      T.netWS -= dt;
      if (T.netWS < 0) { T.netWS = 0.5; net.send({ t: 'ws', ws: this.worldState() }); }
    }
  }
  onNet(m, from) {
    const net = this.net;
    switch (m.t) {
      case 'hello': // host only: a new player joins mid-game
        if (!net.isHost) break;
        net.send({ t: 'welcome', you: from, w: this.welcomeFor() }, from);
        net.send({ t: 'join', id: from, name: m.name, char: m.char }, null, from);
        this.addRemote(from, m.name, m.char);
        break;
      case 'join': this.addRemote(m.id, m.name, m.char); break;
      case 'leave': this.removeRemote(m.id); break;
      case 'p': {
        if (net.isHost) net.send(m, null, from);
        if (m.id === net.id) break;
        let r = this.remotes.get(m.id); if (!r) break;
        r.seen = performance.now();
        r.target.set(m.x, m.y, m.z); r.tyaw = m.yaw; r.speed = m.s; r.action = ACT[m.a] || 'idle'; r.warmth = m.w;
        if (!!m.f !== r.frozen) r.frozen = !!m.f;
        r.evac = !!m.e;
        break;
      }
      case 'op': {
        if (net.isHost) net.send(m, null, from);
        const o = m.o; for (let i = 0; i + 4 < o.length; i += 5) this.snowOp(o[i] === 0 ? 'c' : 'a', o[i + 1], o[i + 2], o[i + 3], o[i + 4], false, true);
        break;
      }
      case 'ev': {
        if (net.isHost) {
          if (m.ev.e === 'give') { const to = m.ev.to; if (to === net.id) this.applyEv(m.ev, true); else net.send(m, to); break; }
          net.send(m, null, from);
        }
        this.applyEv(m.ev, true);
        break;
      }
      case 'bots': if (!net.isHost) this.applyBotState(m.b); break;
      case 'ws': if (!net.isHost) this.applyWorldState(m.ws); break;
      case 'ann': if (!net.isHost) this.announce(m.k); break;
      case 'say': if (!net.isHost) { const b = this.bots[m.id]; if (b) { this.hud.say(b.id, m.text, 3.8); Audio.voice(m.text, b.pitch, b.pos); if (b.state === 'trapped') b.heard = true; } } break;
    }
  }
  sendChat(text) {
    if (!this.net || !this.net.active) { this.hud.say('self', text, 2); this.botQuip('idle'); return; }
    this.net.send({ t: 'ev', ev: { e: 'chat', id: this.net.id, text } });
    this.hud.toast(`You: ${text}`);
  }

  // ---------------------------------------------------------------- render / misc
  render() {
    const r = this.renderer;
    r.autoClear = true;
    r.render(this.scene, this.camera);
    if (!this.evacuated && !this.player.frozen && !this.map.open) {
      r.autoClear = false; r.clearDepth();
      r.render(this.vm.scene, this.vm.camera);
      r.autoClear = true;
    }
  }
  onResize() {
    if (!this.camera) return;
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.vm.setAspect(innerWidth / innerHeight);
    this.fx.setPixelRatio(this.renderer.getPixelRatio());
    if (this.map.open) this.map.show(true);
  }
  setFov(f) { if (this.camera) { this.camera.fov = f; this.camera.updateProjectionMatrix(); } }
  dispose() {
    this.ready = false;
    if (this.tut) { this.tut.dispose(); this.tut = null; }
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); } }
    });
    this.vm.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.hud.root.remove(); this.map.root.remove();
  }
}

function tick() { return new Promise(r => setTimeout(r, 0)); }
function rayPoint(o, d, x, y, z) {
  const px = x - o.x, py = y - o.y, pz = z - o.z;
  const t = px * d.x + py * d.y + pz * d.z;
  if (t < 0) return { t, d: 1e9 };
  const cx = o.x + d.x * t - x, cy = o.y + d.y * t - y, cz = o.z + d.z * t - z;
  return { t, d: Math.hypot(cx, cy, cz) };
}
