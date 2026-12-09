// All menu screens & modal panels (DOM).
import * as THREE from 'three';
import { ROSTER, RARITY, getChar } from '../chars/roster.js';
import { buildCharacter } from '../chars/build.js';
import { portrait } from '../chars/portrait.js';
import { Profile, PERKS, ACHIEVEMENTS, rankFor, xpFor } from '../save.js';
import { Audio } from '../audio.js';
import { Input } from '../input.js';
import { SDK } from '../sdk.js';
import { ITEMS, icon } from '../items.js';
import { FireFX, makeTreeGeometry, buildCampfire } from '../world/props.js';
import { MeshBuilder } from '../world/builder.js';
import { fmtTime, clamp } from '../util.js';
const ONLINE = typeof __ARTIFACT__ === 'undefined' || !__ARTIFACT__;

const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const coinHTML = (n) => `<span class="coin"></span><span>${n}</span>`;
const QUICK_CHAT = ['Over here!', 'Help me!', 'Follow me!', 'I found food!', 'Need a fire!', 'Got a radio part!', 'Wait for me!', 'LOL 😂'];

// ------------------------------------------------------------ 3D menu stage: crooks around a campfire
export class MenuStage {
  constructor(renderer) {
    this.renderer = renderer;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color('#2a3558'); s.fog = new THREE.Fog('#2a3558', 14, 40);
    s.add(new THREE.HemisphereLight(0x8fa6d8, 0x30364a, 0.9));
    const moon = new THREE.DirectionalLight(0xaabbff, 0.8); moon.position.set(-5, 8, -3); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 }); s.add(moon);
    const fill = new THREE.DirectionalLight(0xffe2c4, 0.75); fill.position.set(2, 4, 10); s.add(fill);
    this.fireLight = new THREE.PointLight(0xff9040, 30, 12, 1.6); this.fireLight.position.set(0, 0.8, 0); this.fireLight.castShadow = true; this.fireLight.shadow.mapSize.set(512, 512); s.add(this.fireLight);
    // ground
    const g = new THREE.CircleGeometry(30, 64); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, (Math.sin(x * 0.7) * Math.cos(y * 0.5) * 0.12) + Math.max(0, Math.hypot(x, y) - 7) * 0.18); }
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf1f5fb, roughness: 0.92 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; s.add(ground);
    // campfire
    const b = new MeshBuilder(); buildCampfire(b, 0, 0, 0, false);
    for (const [x, z, r] of [[-2.6, 0.4, 0.4], [2.5, 0.6, -0.5]]) b.cyl('wood', 0.2, 0.2, 1.6, x, 0.2, z, 0x7a4c2a, { rz: Math.PI / 2, ry: r, seg: 10 });
    s.add(b.build({ cast: true, receive: true }));
    this.fire = new FireFX(1); s.add(this.fire.group);
    // trees ring
    const tg = makeTreeGeometry(0, 20), tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2 + Math.random() * 0.2, r = 9 + Math.random() * 6;
      const tx = Math.cos(a) * r, tz = Math.sin(a) * r - 3; if (tz > 1 && Math.abs(tx - 1) < 9) continue;
      const t = new THREE.Mesh(tg, tm); t.position.set(tx, 0, tz); t.scale.setScalar(0.8 + Math.random() * 0.6); t.rotation.y = Math.random() * 6; t.castShadow = true; s.add(t);
    }
    // snowflakes
    const N = 900, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 30; pos[i * 3 + 1] = Math.random() * 12; pos[i * 3 + 2] = (Math.random() - 0.5) * 30; }
    this.flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, transparent: true, opacity: 0.8 }));
    s.add(this.flakes);
    this.cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 100);
    this.rigs = []; this.hero = null; this.t = 0;
  }
  setHero(id) {
    if (this.hero) { this.scene.remove(this.hero.root); this.hero.dispose(); }
    this.hero = buildCharacter(getChar(id));
    this.hero.root.position.set(1.25, 0, 1.95); this.hero.root.rotation.y = -0.22;
    this.scene.add(this.hero.root);
    this.hero.cheerT = 1.6;
  }
  setCrew(ids) {
    for (const r of this.rigs) { this.scene.remove(r.root); r.dispose(); }
    this.rigs = [];
    const spots = [[-1.7, 0.25], [1.15, -1.45], [-0.75, -1.55]];
    ids.slice(0, 3).forEach((id, i) => {
      const r = buildCharacter(getChar(id)); const [x, z] = spots[i];
      r.root.position.set(x, 0, z); r.root.rotation.y = Math.atan2(-x, -z); this.scene.add(r.root); r.act = 'warm'; r.actT = 3 + Math.random() * 5; this.rigs.push(r);
    });
  }
  update(dt) {
    this.t += dt;
    const t = this.t;
    this.fire.update(dt, t);
    this.fireLight.intensity = 26 + Math.sin(t * 11) * 3 + Math.sin(t * 23) * 2;
    if (this.hero) { this.hero.cheerT -= dt; this.hero.update(dt, { speed: 0, grounded: true, action: this.hero.cheerT > 0 ? 'cheer' : 'idle' }); }
    for (const r of this.rigs) {
      r.actT -= dt; if (r.actT < 0) { r.act = r.act === 'warm' ? (Math.random() < 0.3 ? 'wave' : 'idle') : 'warm'; r.actT = 2 + Math.random() * 5; }
      r.update(dt, { speed: 0, grounded: true, action: r.act });
    }
    const p = this.flakes.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * (0.6 + (i % 7) * 0.1); if (y < 0) y += 12; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t + i) * 0.003); }
    p.needsUpdate = true;
    const a = Math.sin(t * 0.08) * 0.35 - 0.25;
    this.cam.position.set(Math.sin(a) * 6.2 + 1.4, 2.0, Math.cos(a) * 6.2 + 1.4);
    this.cam.lookAt(-0.55, 0.9, 0.7);
  }
  render() { this.renderer.render(this.scene, this.cam); }
  resize() { this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix(); }
  dispose() { this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); if (this.hero) this.hero.dispose(); for (const r of this.rigs) r.dispose(); }
}

// ------------------------------------------------------------ menus
export class Menus {
  constructor(app) {
    this.app = app;
    this.layer = $('<div class="ui" id="menus"></div>'); document.body.appendChild(this.layer);
    this.modal = null; this.menuRoot = null;
  }
  clear() { if (this.modal) { this.modal.remove(); this.modal = null; } }
  open(html, opts = {}) {
    this.clear();
    const el = $(`<div class="screen ${opts.dim === false ? '' : 'dim'}"><div class="panel ${opts.cls || ''}">${html}</div></div>`);
    this.layer.appendChild(el); this.modal = el;
    el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && opts.on) { Audio.play('click'); opts.on(b.dataset.a, b, e); } });
    return el;
  }
  get game() { return this.app.game; }
  uiOpen(on) { if (this.game) this.game.uiOpen = on; }

  // ----------------------------------------------------------- MAIN MENU
  showMain() {
    this.hideMain();
    const P = Profile.data;
    const lvl = P.level;
    const m = $(`<div id="menu" class="ui">
      <div class="mtitle out">COLD CASE<br>CREW<small>The Great Snowed-In Getaway</small></div>
      <div class="mstats out">
        <div class="coins">${coinHTML(P.coins)}</div>
        <div class="rank">Lv ${lvl} · ${rankFor(lvl)}</div>
        <div class="xpbar"><i style="width:${Math.round(P.xp / xpFor(lvl) * 100)}%"></i></div>
        <div class="rank" style="font-size:16px">Escapes: ${P.stats.escapes} · Best: ${P.stats.bestTime ? fmtTime(P.stats.bestTime) : '--'}</div>
      </div>
      <div class="mbtns">
        <button class="btn big green" data-a="play">▶ NEW CASE</button>
        <button class="btn blue" data-a="coop">👥 PLAY WITH FRIENDS</button>
        <button class="btn" data-a="lineup">🕵️ CREW LINEUP</button>
        <button class="btn purple" data-a="locker">🧤 GEAR LOCKER</button>
        <div class="row" style="justify-content:flex-start;margin:0">
          <button class="btn grey small" data-a="trophies">🏆 Trophies</button>
          <button class="btn grey small" data-a="settings">⚙ Settings</button>
          <button class="btn grey small" data-a="help">❔ How to play</button>
        </div>
      </div>
      <div class="charname out"><div class="n">${getChar(P.selected).name}</div><div class="t">${getChar(P.selected).title}</div></div>
    </div>`);
    document.body.appendChild(m); this.menuRoot = m;
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return; Audio.resume(); Audio.play('click');
      const a = b.dataset.a;
      if (a === 'play') this.app.newRun({});
      if (a === 'coop') { if (ONLINE) this.app.newRun({ host: true }); else this.showNoOnline(); }
      if (a === 'lineup') this.showLineup();
      if (a === 'locker') this.showLocker();
      if (a === 'trophies') this.showTrophies();
      if (a === 'settings') this.showSettings();
      if (a === 'help') this.showHelp();
    });
    const bonus = Profile.claimDaily();
    if (bonus) setTimeout(() => this.open(`<h1>Daily Loot!</h1><p style="text-align:center;font-size:22px">Day ${P.daily.streak} streak bonus</p><div class="row coins" style="font-size:40px;margin:14px">${coinHTML('+' + bonus)}</div><p style="text-align:center">Come back tomorrow for a bigger bonus!</p><div class="row"><button class="btn green" data-a="ok">Sweet!</button></div>`, { on: () => { this.clear(); this.showMain(); } }), 600);
  }
  hideMain() { if (this.menuRoot) { this.menuRoot.remove(); this.menuRoot = null; } }
  refreshMain() { if (this.menuRoot) this.showMain(); }

  // ----------------------------------------------------------- LINEUP
  showLineup() {
    const P = Profile.data;
    let sel = P.selected;
    const card = (c) => {
      const owned = P.owned.includes(c.id);
      return `<div class="cc ${owned ? '' : 'locked'} ${c.id === sel ? 'sel' : ''}" data-a="pick" data-id="${c.id}"><span class="rar rar-${c.rarity}"></span><img data-pid="${c.id}"><div class="nm">${c.name}</div><div class="pr">${owned ? (c.id === P.selected ? '✔ Selected' : 'Owned') : '🪙 ' + c.price}</div></div>`;
    };
    const el = this.open(`<h1>CREW LINEUP</h1>
      <div class="row" style="justify-content:space-between;margin-bottom:8px"><div class="coins out-s">${coinHTML(P.coins)}</div><div id="ccinfo" style="font-size:20px;text-align:right"></div></div>
      <div class="grid">${ROSTER.map(card).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn" data-a="close">Back</button></div>`, {
      on: (a, b) => {
        if (a === 'close') { this.clear(); this.showMain(); return; }
        if (a === 'pick') { sel = b.dataset.id; this.app.stage && this.app.stage.setHero(sel); info(); el.querySelectorAll('.cc').forEach(x => x.classList.toggle('sel', x.dataset.id === sel)); }
        if (a === 'buy') {
          const c = getChar(sel);
          if (P.coins < c.price) { Audio.play('error'); return; }
          P.coins -= c.price; P.owned.push(c.id); P.selected = c.id; Profile.save(); Audio.play('achieve');
          Profile.checkStatAchievements();
          this.showLineup(); this.app.stage && this.app.stage.setHero(c.id);
        }
        if (a === 'select') { P.selected = sel; Profile.save(); Audio.play('select'); this.showLineup(); }
      }
    });
    const info = () => {
      const c = getChar(sel), owned = P.owned.includes(c.id), R = RARITY[c.rarity] || {};
      el.querySelector('#ccinfo').innerHTML = `<b style="font-size:26px">${c.name}</b> <span style="color:${R.color || '#888'}">${(R.label || c.rarity).toUpperCase()}</span><br><i>${c.title}</i><br>` +
        (owned ? (P.selected === c.id ? '<button class="btn small green" disabled>Selected</button>' : '<button class="btn small green" data-a="select">Select</button>') : `<button class="btn small" data-a="buy" ${P.coins < c.price ? 'disabled' : ''}>Unlock for 🪙 ${c.price}</button>`);
    };
    info();
    // portraits rendered lazily
    const imgs = [...el.querySelectorAll('img[data-pid]')];
    let i = 0;
    const step = () => { if (!el.isConnected) return; const t0 = performance.now(); while (i < imgs.length && performance.now() - t0 < 12) { const im = imgs[i++]; im.src = portrait(this.app.renderer, getChar(im.dataset.pid), true); } if (i < imgs.length) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ----------------------------------------------------------- LOCKER
  showLocker() {
    const P = Profile.data;
    const rows = Object.entries(PERKS).map(([id, p]) => {
      const lv = P.perks[id] || 0, max = lv >= p.max, cost = p.cost[lv];
      return `<div class="perk"><div class="ic">${p.icon}</div><div class="info"><h2>${p.name} <span style="font-size:16px;color:#6a6a7a">${p.desc}</span></h2><div style="font-size:16px">${lv ? p.fx(lv) : 'Not owned'}${!max ? ` → <b>${p.fx(lv + 1)}</b>` : ''}</div><div class="pips">${Array.from({ length: p.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div></div>
        ${max ? '<button class="btn small grey" disabled>MAX</button>' : `<button class="btn small" data-a="up" data-id="${id}" ${P.coins < cost ? 'disabled' : ''}>🪙 ${cost}</button>`}</div>`;
    }).join('');
    this.open(`<h1>GEAR LOCKER</h1><div class="row coins out-s" style="justify-content:flex-start">${coinHTML(P.coins)}</div><div style="width:min(640px,86vw)">${rows}</div><div class="row"><button class="btn" data-a="close">Back</button></div>`, {
      on: (a, b) => {
        if (a === 'close') { this.clear(); this.showMain(); return; }
        if (a === 'up') { const id = b.dataset.id, p = PERKS[id], lv = P.perks[id] || 0; if (P.coins >= p.cost[lv]) { P.coins -= p.cost[lv]; P.perks[id] = lv + 1; Profile.save(); Audio.play('levelup'); this.showLocker(); } }
      }
    });
  }
  showTrophies() {
    const P = Profile.data;
    const rows = ACHIEVEMENTS.map(a => `<div class="ach ${P.ach[a.id] ? '' : 'off'}"><div class="ic">${P.ach[a.id] ? '🏆' : '🔒'}</div><div style="flex:1"><b style="font-size:20px">${a.name}</b><div style="font-size:15px">${a.desc}${a.stat ? ` (${Math.min(a.goal, Math.round(P.stats[a.stat]))}/${a.goal})` : ''}</div></div><div>🪙 ${a.reward}</div></div>`).join('');
    const S = P.stats;
    this.open(`<h1>TROPHIES</h1><div style="width:min(600px,86vw)">${rows}</div>
      <h2>Rap sheet</h2><div class="res-stats" style="font-size:18px"><span>Cases taken</span><span class="v">${S.runs}</span><span>Escapes</span><span class="v">${S.escapes}</span><span>Snow dug</span><span class="v">${Math.round(S.dug)} m³</span><span>Fires lit</span><span class="v">${S.fires}</span><span>Snacks eaten</span><span class="v">${S.eaten}</span><span>Crew rescued</span><span class="v">${S.rescued}</span><span>Times frozen</span><span class="v">${S.frozen}</span></div>
      <div class="row"><button class="btn" data-a="close">Back</button></div>`, { on: (a) => { if (a === 'close') { this.clear(); this.app.state === 'menu' ? this.showMain() : this.showPause(); } } });
  }
  showSettings(back = null) {
    const S = Profile.data.settings;
    const el = this.open(`<h1>SETTINGS</h1><div style="width:min(520px,86vw)">
      <div class="setting">Mouse sensitivity <input type="range" min="0.2" max="3" step="0.05" value="${S.sens}" data-k="sens"></div>
      <div class="setting">Field of view <input type="range" min="60" max="100" step="1" value="${S.fov}" data-k="fov"></div>
      <div class="setting">Master volume <input type="range" min="0" max="1" step="0.05" value="${S.master}" data-k="master"></div>
      <div class="setting">Music <input type="range" min="0" max="1" step="0.05" value="${S.music}" data-k="music"></div>
      <div class="setting">Sound effects <input type="range" min="0" max="1" step="0.05" value="${S.sfx}" data-k="sfx"></div>
      <div class="setting">Invert mouse Y <input type="checkbox" ${S.invert ? 'checked' : ''} data-k="invert"></div>
      <div class="setting">Camera bob <input type="checkbox" ${S.bob ? 'checked' : ''} data-k="bob"></div>
      <div class="setting">Show FPS <input type="checkbox" ${S.fps ? 'checked' : ''} data-k="fps"></div>
      <div class="setting">Graphics <select data-k="quality" style="font:18px 'Lilita One';border:3px solid #2a2230;border-radius:10px;padding:4px">${['auto', 'low', 'med', 'high'].map(q => `<option ${S.quality === q ? 'selected' : ''}>${q}</option>`).join('')}</select></div>
      <p style="font-size:15px;opacity:0.7">Graphics changes apply on the next case.</p>
      </div><div class="row"><button class="btn" data-a="close">Done</button></div>`, { on: (a) => { if (a === 'close') { Profile.save(); this.clear(); if (back) back(); else if (this.app.state === 'menu') this.showMain(); else this.showPause(); } } });
    el.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.k; const v = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : +inp.value;
      S[k] = v; this.app.applySettings();
    }));
  }
  // preview builds (e.g. an embedded page that blocks WebRTC) have no online rooms
  showNoOnline() {
    this.open(`<h1>PLAY WITH FRIENDS</h1><p style="text-align:center">Online co-op for up to 4 players is part of the full CrazyGames release.<br>In this preview your AI crewmates join the case instead.</p>
      <div class="row"><button class="btn green" data-a="solo">▶ Play with the AI crew</button><button class="btn" data-a="back">Back</button></div>`, { on: (a) => { this.clear(); if (a === 'solo') this.app.newRun({}); } });
  }
  showHelp(back) {
    this.open(`<h1>HOW TO PLAY</h1><div style="width:min(660px,88vw);font-size:18px">
      <p>A freak blizzard buried the village while your crew of lovable crooks was hiding out. <b>Dig tunnels</b>, <b>scavenge</b> houses, <b>warm up by fires</b>, crack the <b>rescue frequency</b> and <b>call for help</b> before you all turn into popsicles!</p>
      <div class="res-stats" style="font-size:17px;grid-template-columns:auto 1fr">
        <span><b>WASD</b></span><span>Move · <b>Shift</b> run · <b>Space</b> jump</span>
        <span><b>Left click</b></span><span>Dig with the shovel / use selected item</span>
        <span><b>Right click</b></span><span>Pack snow (build walls & stairs)</span>
        <span><b>E (hold)</b></span><span>Search, open doors, light fires, rescue & thaw crew</span>
        <span><b>1 – 5 / wheel</b></span><span>Shovel & pocket slots · <b>Q</b> quick-swap</span>
        <span><b>G</b></span><span>Share item with a crewmate / drop it</span>
        <span><b>C</b></span><span>Compass: red = north, <b style="color:#c89a10">gold = your goal</b></span>
        <span><b>M</b></span><span>Village map (click to drop a pin)</span>
        <span><b>F</b></span><span>Flashlight · <b>H</b> crew wait/follow · <b>T</b> quick chat</span>
      </div>
      <p>🔥 Cold drains fast outside, slower in tunnels, and stops by fires or in a room with a lit stove. Blizzards are brutal — get under cover!</p>
      <p>🕵️ Clue notes reveal the frequency digits <i>and</i> where the radio parts are. The radio's signal meter also helps you tune by ear.</p>
      <p>🚁 After the call: clear the helipad, light all 4 beacons, then climb the ladder!</p>
    </div><div class="row"><button class="btn blue" data-a="tut">🎓 Play the tutorial</button><button class="btn" data-a="close">Got it!</button></div>`, { on: (a) => {
      this.clear();
      if (a === 'tut') { if (this.app.state === 'game' && this.game) { this.game.startTutorial(); this.resume(); } else { Profile.data.tutorialDone = false; Profile.save(); this.app.newRun({}); } return; }
      if (back) back(); else if (this.app.state === 'menu') this.showMain(); else this.showPause(); } });
  }

  // ----------------------------------------------------------- PAUSE
  showPause() {
    const g = this.game; if (!g) return;
    this.uiOpen(true);
    const canInvite = ONLINE && !(g.net && g.net.isClient);
    const players = g.remotes.size + 1;
    this.open(`<h1>PAUSED</h1><p style="text-align:center">Case #${g.caseNo}: ${g.caseTitle} · ${fmtTime(g.time)}</p>
      <div class="col" style="margin-top:10px">
        <button class="btn green" data-a="resume" style="min-width:280px">▶ Resume</button>
        ${canInvite ? `<button class="btn blue" data-a="invite" style="min-width:280px">👥 Invite friends (${players}/4)</button>` : ''}
        <button class="btn" data-a="help" style="min-width:280px">❔ Controls</button>
        <button class="btn grey" data-a="settings" style="min-width:280px">⚙ Settings</button>
        <button class="btn red small" data-a="quit">Abandon case</button>
      </div>`, {
      on: (a) => {
        if (a === 'resume') this.resume();
        if (a === 'invite') this.showInvite();
        if (a === 'help') this.showHelp(() => this.showPause());
        if (a === 'settings') this.showSettings(() => this.showPause());
        if (a === 'quit') this.open(`<h1>Abandon the case?</h1><p style="text-align:center">You'll keep only a little loot.</p><div class="row"><button class="btn red" data-a="yes">Abandon</button><button class="btn green" data-a="no">Keep playing</button></div>`, { on: (b) => { if (b === 'yes') { this.clear(); this.app.abandon(); } else this.showPause(); } });
      }
    });
    this.app.sdk.gameplayStop();
  }
  resume() {
    this.clear(); this.uiOpen(false);
    Input.lock(); Audio.resume();
    this.app.sdk.gameplayStart();
  }
  async showInvite() {
    const g = this.game;
    this.open(`<h1>INVITE FRIENDS</h1><p style="text-align:center">Setting up your hideout for visitors...</p>`, {});
    let link;
    try { link = await this.app.hostCurrent(); }
    catch (e) { this.open(`<h1>Oops</h1><p style="text-align:center">Couldn't open the room (${e && e.message || e}).<br>Check your connection and try again.</p><div class="row"><button class="btn" data-a="back">Back</button></div>`, { on: () => this.showPause() }); return; }
    const names = [g.name + ' (you)', ...[...g.remotes.values()].map(r => r.name)];
    const el = this.open(`<h1>INVITE FRIENDS</h1><p style="text-align:center">Send this link to up to 3 friends — they'll join your case right away!</p>
      <input class="invite" readonly value="${link}"><div class="row"><button class="btn blue" data-a="copy">📋 Copy link</button></div>
      <div class="plist">${names.map(n => `<span class="p">${n}</span>`).join('')}</div>
      <div class="row"><button class="btn green" data-a="resume">▶ Back to the game</button></div>`, {
      on: (a) => {
        if (a === 'copy') { const inp = el.querySelector('.invite'); inp.select(); try { navigator.clipboard.writeText(link); } catch (e) { document.execCommand('copy'); } this.app.game.hud.toast('Invite link copied!'); }
        if (a === 'resume') this.resume();
      }
    });
  }

  // ----------------------------------------------------------- RESULTS
  showResults(r, game) {
    this.uiOpen(true);
    const P = Profile.data;
    const before = P.coins;
    Profile.addCoins(r.coins);
    const ups = Profile.addXP(r.xp);
    const stars = [0, 1, 2].map(i => `<span class="s ${i < r.stars ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.25}s">★</span>`).join('');
    const loot = r.lootItems.length ? r.lootItems.map(id => `<img src="${icon(id)}" title="${ITEMS[id].name}" style="width:46px;height:46px">`).join('') : '<i>none</i>';
    const el = this.open(`<h1>${r.escaped ? 'ESCAPED!' : 'CASE CLOSED'}</h1>
      <div class="stars">${stars}</div>
      <div style="text-align:center;font-size:16px;opacity:0.8">★ Escape &nbsp; ★ Rescue the whole crew &nbsp; ★ Under 15:00</div>
      <div class="res-stats" style="width:min(460px,84vw);margin:10px auto">
        <span>Time</span><span class="v">${fmtTime(r.time)}</span>
        <span>Crew rescued</span><span class="v">${r.crew}/${r.crewTotal}</span>
        <span>Clues cracked</span><span class="v">${r.clues}/3</span>
        <span>Snow dug</span><span class="v">${r.dug} m³</span>
        <span>Fires lit</span><span class="v">${r.fires}</span>
        <span>Loot smuggled out</span><span class="v">🪙 ${r.loot}</span>
      </div>
      <div class="row" style="gap:4px">${loot}</div>
      <div class="row coins" style="font-size:38px;margin:12px">${coinHTML('+' + r.coins)}</div>
      <div class="row" style="font-size:18px">+${r.xp} XP · Lv ${P.level} ${rankFor(P.level)}${ups ? ' <b style="color:#3fbf60">LEVEL UP!</b>' : ''}</div>
      <div class="row" style="margin-top:8px">
        <button class="btn purple" data-a="double">Double loot <span class="ad">AD</span></button>
        <button class="btn green" data-a="again">▶ Next case</button>
        <button class="btn grey" data-a="menu">Main menu</button>
      </div>`, {
      on: async (a, b) => {
        if (a === 'double') {
          b.disabled = true;
          const ok = await this.app.rewardedAd();
          if (ok) { Profile.addCoins(r.coins); Audio.play('coin'); el.querySelector('.coins').innerHTML = coinHTML('+' + r.coins * 2); b.textContent = 'Doubled!'; }
          else { b.disabled = false; }
        }
        if (a === 'again') { this.clear(); this.app.newRun({ ad: true, host: !!(game.net && game.net.isHost && game.remotes.size) }); }
        if (a === 'menu') { this.clear(); this.app.toMenu(true); }
      }
    });
    if (r.escaped) Audio.play('achieve'); if (ups) setTimeout(() => Audio.play('levelup'), 900);
  }

  // ----------------------------------------------------------- FROZEN
  openFrozen(game) {
    this.uiOpen(true); Input.unlock();
    const coop = game.net && game.net.active && game.remotes.size > 0;
    const crewNear = game.bots.some(b => b.state === 'follow' && !b.frozen && b.pos.distanceTo(game.player.pos) < 40);
    const el = this.open(`<h1>❄ FROZEN SOLID! ❄</h1>
      <p style="text-align:center;font-size:20px">You turned into a crook-sicle.${coop ? '<br>A teammate can thaw you out (hold E next to you)!' : crewNear ? '<br>Your crew is coming to chip you out!' : ''}</p>
      <div class="col" style="margin-top:10px">
        <button class="btn purple" data-a="ad" style="min-width:300px">Thaw out now <span class="ad">AD</span></button>
        <button class="btn" data-a="home" style="min-width:300px" ${coop || crewNear ? 'disabled' : ''}>Wake up in the hideout</button>
        <p style="text-align:center;font-size:15px;opacity:0.75">Waking up in the hideout makes you drop one pocket item.</p>
      </div>`, {
      dim: false, cls: 'frozen',
      on: async (a, b) => {
        if (a === 'ad') { b.disabled = true; const ok = await this.app.rewardedAd(); if (ok) { game.unfreezeLocal(85); this.closeFrozen(); Input.lock(); } else b.disabled = false; }
        if (a === 'home') { game.respawnHideout(); this.closeFrozen(); Input.lock(); }
      }
    });
    if (coop || crewNear) setTimeout(() => { const hb = el.querySelector('[data-a=home]'); if (hb) hb.disabled = false; }, coop ? 15000 : 12000);
  }
  closeFrozen() { if (this.modal && this.modal.querySelector('.frozen')) { this.clear(); } this.uiOpen(false); }

  // ----------------------------------------------------------- RADIO
  openRadio(game) {
    this.uiOpen(true); Input.unlock();
    const f = game.world.frequency;
    const known = game.freqHint();
    let d = this.radioDigits || [1, 0, 0, 0];
    const el = this.open(`<h1 style="color:#c8ffc8">📻 RANGER RADIO</h1>
      <div class="screen2" id="rscr">Tune the dials to the rescue channel, then press CALL.<br>Your notes say: <b>${known} MHz</b></div>
      <div class="dials">${[0, 1, 2, 3].map(i => `${i === 3 ? '<span class="dot">.</span>' : ''}<div class="dial"><button data-a="up" data-i="${i}">▲</button><div class="d" data-d="${i}">${d[i]}</div><button data-a="dn" data-i="${i}">▼</button></div>`).join('')}<span style="font-size:26px;margin-left:6px">MHz</span></div>
      <div style="font-size:16px">SIGNAL</div><div class="meter"><i id="rmeter"></i></div>
      <div class="row"><button class="btn green" data-a="call">📞 CALL FOR RESCUE</button><button class="btn grey" data-a="close">Leave</button></div>`, {
      cls: 'radio',
      on: (a, b) => {
        if (a === 'up' || a === 'dn') { const i = +b.dataset.i; d[i] = (d[i] + (a === 'up' ? 1 : 9)) % 10; Audio.play('beep'); upd(); }
        if (a === 'close') close();
        if (a === 'call') {
          if (d.every((v, i) => v === f[i])) {
            game.doEv({ e: 'call', eta: 150 });
            el.querySelector('#rscr').innerHTML = '"...Copy that, Frostbury! Rescue chopper inbound. Clear the helipad and light the beacons!"';
            setTimeout(close, 2600);
          } else { Audio.play('error'); el.querySelector('#rscr').innerHTML = '<i>Only static... wrong channel. Listen to the signal meter and check your clue notes!</i>'; }
        }
      }
    });
    const upd = () => {
      el.querySelectorAll('[data-d]').forEach(x => x.textContent = d[+x.dataset.d]);
      const correct = d.filter((v, i) => v === f[i]).length;
      el.querySelector('#rmeter').style.width = (10 + correct * 22.5) + '%';
      game.radioStatic = 1 - correct / 4; game.radioTone = correct === 4 ? 1 : 0;
      this.radioDigits = d;
    };
    const close = () => { game.radioStatic = 0; game.radioTone = 0; this.clear(); this.uiOpen(false); Input.lock(); removeEventListener('keydown', key); };
    const key = (e) => { if (e.code === 'Escape') close(); };
    addEventListener('keydown', key);
    el.addEventListener('wheel', e => { const dd = e.target.closest('[data-d]'); if (dd) { const i = +dd.dataset.d; d[i] = (d[i] + (e.deltaY < 0 ? 1 : 9)) % 10; Audio.play('beep'); upd(); } }, { passive: true });
    upd();
  }
  showClue(game, i) {
    const c = game.clueText(i);
    this.uiOpen(true); Input.unlock();
    this.open(`<div style="max-width:520px;background:#f4ecd2;border:4px dashed #b8a070;border-radius:12px;padding:18px;transform:rotate(-1deg)">
      <div style="font-size:15px;color:#8a6a40">CLUE ${i + 1}/3</div><h2>${c.title}</h2><p style="font-size:21px;line-height:1.35">${c.body}</p></div>
      <p style="text-align:center">Frequency so far: <b>${game.freqHint()} MHz</b> · Part locations are marked <b>!</b> on your map (M)</p>
      <div class="row"><button class="btn green" data-a="ok">Noted!</button></div>`, { on: () => { this.clear(); this.uiOpen(false); Input.lock(); } });
  }
  toggleChat(game) {
    if (this.chatEl) { this.chatEl.remove(); this.chatEl = null; this.uiOpen(false); Input.lock(); return; }
    if (this.app.sdk.settings.disableChat) { game.hud.toast('Chat is disabled'); return; }
    this.uiOpen(true); Input.unlock();
    const el = $(`<div class="chatwheel ui">${QUICK_CHAT.map((t, i) => `<button class="btn small" data-i="${i}">${i + 1}. ${t}</button>`).join('')}</div>`);
    document.body.appendChild(el); this.chatEl = el;
    el.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; game.sendChat(QUICK_CHAT[+b.dataset.i]); this.toggleChat(game); });
  }
}
