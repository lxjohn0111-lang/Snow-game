// Cold Case Crew — entry point. Boots straight into gameplay (menus only appear after the first case).
import * as THREE from 'three';
import { SDK } from './sdk.js';
import { Profile } from './save.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { renderIcons } from './items.js';
import { Game } from './game.js';
import { Menus, MenuStage } from './ui/menus.js';
import { Net, newRoomId } from './net.js';

const TIPS = [
  'Tip: Tunnels are warmer than the open air — dig in when a blizzard hits!',
  'Tip: A lit stove makes a whole room cozy.',
  'Tip: Clue notes reveal the frequency AND where the radio parts are hidden.',
  'Tip: The gold compass needle points to your next goal. Press C!',
  'Tip: Share snacks with your crew (G) — hungry crooks get cold faster.',
  'Tip: Ghost pepper sauce lets you breathe fire. Use responsibly-ish.',
  'Tip: Right-click packs snow — build stairs out of a pit!',
  'Tip: Valuables you escape with turn into Loot to unlock new crooks.',
];

const app = {
  renderer: null, quality: 'med', sdk: SDK, menus: null, game: null, stage: null, state: 'loading', net: null,
  fpsEl: null, frames: 0, fpsT: 0,
};
window.__app = app; window.__Input = Input;

function loadingUI() {
  const el = document.createElement('div'); el.id = 'loading'; el.className = 'ui';
  el.innerHTML = `<div class="logo out">COLD CASE<br>CREW<small>The Great Snowed-In Getaway</small></div><div class="bar"><div class="fill"></div></div><div class="tip out-s">${TIPS[Math.floor(Math.random() * TIPS.length)]}</div>`;
  for (let i = 0; i < 40; i++) { const f = document.createElement('div'); f.className = 'flake'; f.textContent = '❄'; f.style.left = Math.random() * 100 + 'vw'; f.style.fontSize = (8 + Math.random() * 18) + 'px'; f.style.animationDuration = (5 + Math.random() * 8) + 's'; f.style.animationDelay = (-Math.random() * 10) + 's'; el.appendChild(f); }
  document.body.appendChild(el);
  return {
    el, set(p, msg) { el.querySelector('.fill').style.width = Math.round(p * 100) + '%'; if (msg) el.querySelector('.tip').textContent = msg; },
    show() { el.style.display = 'flex'; el.style.opacity = 1; el.querySelector('.tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)]; },
    hide() { el.style.opacity = 0; setTimeout(() => { el.style.display = 'none'; }, 600); },
  };
}

function pickQuality() {
  const q = Profile.data.settings.quality;
  if (q !== 'auto') return q;
  const dev = SDK.deviceType;
  const touch = dev ? dev !== 'desktop' : (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
  if (touch) return 'low';
  const mem = navigator.deviceMemory || 8;
  return mem <= 4 ? 'low' : 'med';
}

function makeRenderer() {
  const q = app.quality;
  const r = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: 'high-performance', stencil: false });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 1.75 : q === 'med' ? 1.25 : 0.9));
  r.setSize(innerWidth, innerHeight);
  r.shadowMap.enabled = q !== 'low'; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  r.outputColorSpace = THREE.SRGBColorSpace;
  document.getElementById('app').appendChild(r.domElement);
  return r;
}

app.applySettings = () => {
  const S = Profile.data.settings;
  Audio.setVolumes({ master: S.master, music: S.music, sfx: S.sfx });
  if (app.game) app.game.setFov(S.fov);
  if (app.fpsEl) app.fpsEl.style.display = S.fps ? '' : 'none';
};

let loader;
async function boot() {
  loader = loadingUI();
  loader.set(0.02, 'Waking up...');
  const sdkOk = await SDK.init();
  SDK.loadingStart();
  Profile.load();
  if (!Profile.data.name) { Profile.data.name = 'Crook' + Math.floor(100 + Math.random() * 900); Profile.save(); }
  try { const u = await SDK.user(); if (u && u.username) app.playerName = u.username; } catch (e) { }
  app.playerName = app.playerName || Profile.data.name;
  SDK.onSettings(s => Audio.setMuted(!!s.muteAudio));
  Audio.setMuted(!!SDK.settings.muteAudio);
  try { await Promise.race([document.fonts.load('40px "Lilita One"'), new Promise(r => setTimeout(r, 2500))]); } catch (e) { }
  app.quality = pickQuality();
  app.renderer = makeRenderer();
  Input.init(app.renderer.domElement);
  renderIcons(app.renderer);
  app.menus = new Menus(app);
  app.fpsEl = document.createElement('div'); app.fpsEl.className = 'fps'; document.body.appendChild(app.fpsEl);
  app.applySettings();
  // audio unlock on first interaction
  const unlock = () => { Audio.resume(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock); addEventListener('touchstart', unlock); addEventListener('touchend', unlock); // (kept on: iOS needs a gesture to resume after interruptions)
  // pointer lock / pause handling
  Input.onLockChange = (locked) => {
    const g = app.game;
    if (!g || app.state !== 'game') return;
    g.hud.clickStart.classList.toggle('hidden', locked || Input.isTouch);
    if (locked) { SDK.gameplayStart(); return; }
    if (g.map.open || g.uiOpen || g.over || g.player.frozen || app.menus.chatEl) return;
    app.menus.showPause();
  };
  Input.onKey = (code) => {
    const g = app.game;
    if (!g || app.state !== 'game' || g.over) return;
    if (code === 'KeyM' && !g.uiOpen) { const open = !g.map.open; g.toggleMap(open); if (open) Input.unlock(); else Input.lock(); }
    else if (code === 'Escape' && g.map.open) { g.toggleMap(false); Input.lock(); }
    else if (code === 'KeyT' && !g.map.open && (!g.uiOpen || app.menus.chatEl)) app.menus.toggleChat(g);
    else if (code === 'Escape' && Input.isTouch && !g.uiOpen) app.menus.showPause();
  };
  addEventListener('resize', () => {
    app.renderer.setSize(innerWidth, innerHeight);
    if (app.game) app.game.onResize();
    if (app.stage) app.stage.resize();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.game && app.state === 'game' && !app.game.uiOpen && !(app.game.net && app.game.net.active)) app.menus.showPause(); });
  // invited? join the host's case directly
  const room = SDK.inviteParam('roomId');
  requestAnimationFrame(loop);
  if (room) {
    try { await joinRoom(room); return; }
    catch (e) { console.warn('join failed', e); loader.set(0.1, 'Could not reach your friend\'s game — starting a solo case'); await wait(1500); }
  }
  await startRun({});
}

async function joinRoom(room) {
  loader.set(0.05, 'Joining your friend\'s case...');
  const net = new Net();
  await net.join(room);
  const welcome = await new Promise((res, rej) => {
    net.on('msg', (m) => { if (m.t === 'welcome') res(m.w); });
    net.send({ t: 'hello', name: app.playerName, char: Profile.data.selected });
    setTimeout(() => rej(new Error('no welcome')), 20000);
  });
  await startRun({ net, welcome, seed: welcome.seed });
}

async function startRun(opts) {
  app.state = 'loading';
  loader.show();
  SDK.loadingStart();
  if (app.game) { const old = app.game; app.game = null; if (!opts.keepNet && old.net && old.net !== opts.net) old.net.close(); old.dispose(); }
  if (app.stage) { app.stage.dispose(); app.stage = null; }
  app.menus.hideMain(); app.menus.clear();
  const seed = opts.seed ?? (Math.random() * 1e9) | 0;
  const game = new Game(app, { seed, charId: Profile.data.selected, name: app.playerName, net: opts.net || null, welcome: opts.welcome || null });
  await game.build((p, msg) => loader.set(0.1 + p * 0.9, msg));
  app.game = game;
  app.state = 'game';
  SDK.loadingStop();
  loader.hide();
  game.start();
  if (Input.isTouch) Input.showTouch(true); else game.hud.clickStart.classList.remove('hidden');
  Input.enabled = true;
  SDK.gameplayStart();
  if (opts.host) setTimeout(() => app.menus.showInvite(), 900);
}

app.newRun = async (opts = {}) => {
  if (opts.ad) await app.midgameAd();
  await startRun({ host: opts.host });
};
app.toMenu = (show = true) => {
  if (app.game) { const g = app.game; app.game = null; if (g.net) g.net.close(); g.dispose(); }
  SDK.hideInviteButton();
  Input.enabled = false; Input.showTouch(false); Input.unlock();
  SDK.gameplayStop();
  app.stage = new MenuStage(app.renderer);
  app.stage.setHero(Profile.data.selected);
  const others = Profile.data.owned.filter(id => id !== Profile.data.selected).sort(() => Math.random() - 0.5);
  while (others.length < 3) others.push(['knuckles', 'lefty', 'pickles', 'mumbles', 'noodle'][others.length]);
  app.stage.setCrew(others);
  app.state = 'menu';
  Audio.setMusic('menu');
  if (show) app.menus.showMain();
};
app.abandon = () => { const g = app.game; if (!g) return; g.over = true; Input.unlock(); const r = { escaped: false, crew: 0, crewTotal: g.bots.length, loot: 0, clues: g.team.clues.filter(Boolean).length, stars: 0, coins: 15 + Math.round(g.stats.dug / 20), xp: 40, time: g.time, dug: Math.round(g.stats.dug), fires: g.stats.fires, eaten: g.stats.eaten, lootItems: [] }; Profile.data.stats.runs++; Profile.save(); app.onGameOver(g, r); };
app.onGameOver = (game, result) => {
  SDK.gameplayStop();
  Input.enabled = false; Input.showTouch(false);
  setTimeout(() => {
    if (app.game !== game) return;
    // switch to the cozy campfire stage behind the results
    const g = app.game; app.game = null; if (g.net) g.net.close(); g.dispose();
    app.toMenu(false);
    if (result.escaped) app.stage.hero.cheerT = 6;
    app.menus.showResults(result, g);
  }, result.escaped ? 1200 : 300);
};
app.hostCurrent = async () => {
  const g = app.game;
  if (!g.net || !g.net.active) {
    const net = new Net(); const room = newRoomId();
    await net.host(room);
    g.net = net; g.setupNet();
  }
  const params = { roomId: g.net.roomId };
  SDK.showInviteButton(params);
  return SDK.inviteLink(params);
};
app.midgameAd = async () => { Audio.duck(true); await SDK.ad('midgame'); Audio.duck(false); };
app.rewardedAd = async () => { Audio.duck(true); const ok = await SDK.ad('rewarded'); Audio.duck(false); return ok; };

// adaptive quality: when the profile is on 'auto', step down resolution and then shadows if the game runs slow
const perf = { t: 0, frames: 0, warm: 0, level: 0 };
function adaptQuality(realDt) {
  if (Profile.data.settings.quality !== 'auto' || app.state !== 'game' || !app.game || document.hidden) { perf.t = perf.frames = 0; perf.warm = 0; return; }
  perf.warm += realDt; if (perf.warm < 4) return; // let shaders & chunks settle
  perf.t += realDt; perf.frames++;
  if (perf.t < 3) return;
  const fps = perf.frames / perf.t; perf.t = perf.frames = 0;
  const r = app.renderer;
  if (fps < 40 && perf.level < 3) {
    perf.level++;
    if (perf.level === 1) r.setPixelRatio(Math.min(r.getPixelRatio(), 1));
    else if (perf.level === 2) { r.shadowMap.enabled = false; if (app.game.atm) app.game.atm.sun.castShadow = false; }
    else r.setPixelRatio(0.75);
    r.setSize(innerWidth, innerHeight);
    console.info('[quality] fps', fps.toFixed(1), '-> level', perf.level);
  }
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const realDt = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.05, realDt); last = now;
  adaptQuality(Math.min(realDt, 1));
  if (app.state === 'game' && app.game) { app.game.update(dt); app.game.render(); }
  else if (app.state === 'menu' && app.stage) { app.stage.update(dt); app.stage.render(); Input.endFrame(); }
  if (Audio.ok && app.state === 'menu') Audio.ambience(dt, { wind: 0.2, indoor: 0.3, fire: 0.6, heli: 0 });
  app.frames++; app.fpsT += Math.min(realDt, 1);
  if (app.fpsT > 0.5) { if (app.fpsEl && Profile.data.settings.fps) app.fpsEl.textContent = Math.round(app.frames / app.fpsT) + ' fps · ' + (app.renderer ? app.renderer.info.render.calls : 0) + ' calls'; window.__fps = app.frames / app.fpsT; app.frames = 0; app.fpsT = 0; }
}
const wait = (ms) => new Promise(r => setTimeout(r, ms));

boot().catch(e => { console.error(e); const el = document.getElementById('loading'); if (el) el.querySelector('.tip').textContent = 'Something went wrong: ' + e.message; });
