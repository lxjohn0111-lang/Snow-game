// First-person hands: mittens + sleeves of the chosen crook, shovel, held items, compass. Rendered in its own pass.
import * as THREE from 'three';
import { itemModel, shovelModel, compassModel } from './items.js';
import { clamp, lerp, angleDiff } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

function knitTexture(col) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < 64; x += 8) for (let y = 0; y < 64; y += 8) { g.beginPath(); g.ellipse(x + 4, y + 4, 2.4, 3.6, 0, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function fabricTexture(col) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},0.05)`; g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.01, 10);
    this.hemi = new THREE.HemisphereLight(0xeef4ff, 0x6a7088, 1.3); this.scene.add(this.hemi);
    this.dir = new THREE.DirectionalLight(0xfff4e8, 1.6); this.dir.position.set(0.6, 1.2, 0.4); this.scene.add(this.dir);
    this.warm = new THREE.PointLight(0xff8a3a, 0, 3, 1.5); this.warm.position.set(0, -0.6, -0.9); this.scene.add(this.warm);
    this.head = new THREE.PointLight(0xfff2d6, 0, 2.5, 1.2); this.head.position.set(0, 0.2, 0.1); this.scene.add(this.head);
    this.rig = new THREE.Group(); this.rig.position.y = 0.2; this.scene.add(this.rig);
    this.shovel = new THREE.Group(); this.rig.add(this.shovel);
    this.shovelSmall = shovelModel(false); this.shovelBig = shovelModel(true); this.shovelBig.visible = false;
    this.shovel.add(this.shovelSmall, this.shovelBig);
    // load of snow on the blade (appears while digging)
    this.load = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9, emissive: 0x4a6a8a, emissiveIntensity: 0.12 }));
    this.load.scale.set(1.1, 0.55, 1); this.load.position.set(0, -0.12, 0.04); this.load.visible = false; this.shovel.add(this.load);
    this.compass = compassModel(); this.compass.scale.setScalar(0.95); this.rig.add(this.compass);
    this.held = new THREE.Group(); this.rig.add(this.held);
    this.heldId = null;
    this.hands = [this.makeHand(-1), this.makeHand(1)];
    this.sleeves = [this.makeSleeve(), this.makeSleeve()];
    this.shoulders = [V(-0.3, -1.05, -0.12), V(0.46, -1.0, -0.1)];
    this.state = { mode: 'shovel', dig: 0, digDur: 0.32, pack: 0, use: 0, useKind: 'eat', swap: 0, compass: 0, warmHands: 0, bobT: 0, bob: 0, sway: [0, 0], torch: 0, hidden: 0, land: 0 };
    this.setCharacter(null);
    this.digPose = 0;
  }
  makeHand(side) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x8e2f30, roughness: 0.95 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.07, 6, 14), mat); body.rotation.x = -Math.PI / 2; body.scale.set(1.05, 1, 0.72); g.add(body);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.045, 4, 10), mat); thumb.position.set(-side * 0.045, 0.012, -0.01); thumb.rotation.set(-1.1, 0, side * 0.7); g.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.062, 0.05, 16), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 1 })); cuff.rotation.x = Math.PI / 2; cuff.position.z = 0.075; g.add(cuff);
    g.userData = { mat, cuff };
    this.rig.add(g);
    return g;
  }
  makeSleeve() {
    const geo = new THREE.CylinderGeometry(0.062, 0.08, 1, 14, 1, true); geo.translate(0, 0.5, 0); geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.85, side: THREE.DoubleSide }));
    this.rig.add(m); return m;
  }
  setCharacter(def) {
    const mitt = def ? def.mitts : '#8e2f30';
    let sleeve = def ? def.jacket.color : '#3b4048';
    if (def && (def.jacket.type === 'vest' || def.jacket.type === 'overalls')) sleeve = def.shirt.c1;
    if (def && def.jacket.type === 'varsity') sleeve = def.jacket.c2 || sleeve;
    const knit = def && ['cardigan', 'turtle'].includes(def.jacket.type);
    for (const h of this.hands) { h.userData.mat.color.set(mitt); h.userData.mat.map = knitTexture('#ffffff'); h.userData.mat.needsUpdate = true; }
    for (const s of this.sleeves) { s.material.map = knit ? knitTexture(sleeve) : fabricTexture(sleeve); s.material.color.set('#ffffff'); s.material.roughness = def && def.jacket.type === 'leather' ? 0.4 : 0.85; s.material.needsUpdate = true; }
    const cuffCol = def && def.boots && def.boots.fur ? def.boots.fur : '#f2efe6';
    for (const h of this.hands) h.userData.cuff.material.color.set(cuffCol);
  }
  setBigShovel(on) { this.shovelBig.visible = on; this.shovelSmall.visible = !on; this.L = on ? 1.05 : 0.95; }
  setHeld(id) {
    if (id === this.heldId) return;
    this.heldId = id;
    for (const c of this.held.children.slice()) this.held.remove(c);
    if (id) { const m = itemModel(id); m.scale.setScalar(id === 'wood' ? 1.0 : 1.5); this.held.add(m); }
    this.state.swap = 1;
  }
  trigger(kind, dur) {
    const s = this.state;
    if (kind === 'dig') { s.dig = 1; s.digDur = dur || 0.32; this.load.visible = true; }
    else if (kind === 'pack') { s.pack = 1; }
    else s.use = 1, s.useKind = kind;
  }
  // p: { moving, speed, grounded, compassUp, warmFire, flashlight, torchOn, light: {hemiColor, hemiI, sunI}, fireWarm, hidden, look:[dx,dy], yaw, needle, goal }
  update(dt, p) {
    const s = this.state, L = this.L || 0.95;
    s.bobT += dt * (p.moving ? (p.sprint ? 11 : 8) : 1.6);
    s.bob += ((p.moving && p.grounded ? 1 : 0.15) - s.bob) * Math.min(1, dt * 6);
    s.sway[0] = lerp(s.sway[0], clamp(-p.look[0] * 0.0015, -0.06, 0.06), Math.min(1, dt * 10));
    s.sway[1] = lerp(s.sway[1], clamp(p.look[1] * 0.0015, -0.06, 0.06), Math.min(1, dt * 10));
    s.compass += ((p.compassUp ? 1 : 0) - s.compass) * Math.min(1, dt * 9);
    s.warmHands += ((p.warmFire && !p.moving && !p.compassUp && s.dig <= 0 && s.use <= 0 ? 1 : 0) - s.warmHands) * Math.min(1, dt * (p.warmFire ? 1.6 : 6));
    s.hidden += ((p.hidden ? 1 : 0) - s.hidden) * Math.min(1, dt * 8);
    s.swap = Math.max(0, s.swap - dt * 4);
    s.land = Math.max(0, s.land - dt * 3);
    const bx = Math.sin(s.bobT) * 0.012 * s.bob, by = -Math.abs(Math.cos(s.bobT)) * 0.016 * s.bob + Math.sin(s.bobT * 0.5) * 0.004 - s.land * 0.05;
    const holdingItem = !!this.heldId;
    const swapDrop = Math.sin(s.swap * Math.PI) * 0.35;
    const hide = s.hidden * 0.8;

    // ---------------- shovel ----------------
    let dig = 0, digLift = 0, digToss = 0;
    if (s.dig > 0) {
      s.dig = Math.max(0, s.dig - dt / s.digDur);
      const t = 1 - s.dig; // 0..1
      if (t < 0.3) dig = t / 0.3; else if (t < 0.55) { dig = 1; digLift = (t - 0.3) / 0.25; } else { dig = 1 - (t - 0.55) / 0.45; digLift = 1 - (t - 0.55) / 0.45; digToss = Math.sin((t - 0.55) / 0.45 * Math.PI); }
      if (t > 0.62) this.load.visible = false;
    }
    let pack = 0; if (s.pack > 0) { s.pack = Math.max(0, s.pack - dt * 4); pack = Math.sin((1 - s.pack) * Math.PI); }
    const shovelAway = (holdingItem ? 1 : 0) + s.warmHands * 0.9;
    const sv = this.shovel;
    const tilt = 0.24 - dig * 0.14 - digLift * 0.26 + pack * 0.25;
    sv.position.set(0.3 + bx + s.sway[0] - digToss * 0.1, -0.52 + by + s.sway[1] - dig * 0.12 + digLift * 0.2 - pack * 0.05 - shovelAway * 0.7 - swapDrop - hide, -1.0 - dig * 0.28 + digLift * 0.1 - pack * 0.15);
    // build quaternion: yaw around camera Y, then pitch handle, then roll
    const qy = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 0.2 - digToss * 0.4);
    const qx = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2 - tilt);
    const qr = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI + digToss * 0.8 + pack * 3.14);
    sv.quaternion.copy(qy).multiply(qx).multiply(qr);
    sv.visible = shovelAway < 0.98;
    // ---------------- held item ----------------
    let use = 0; if (s.use > 0) { s.use = Math.max(0, s.use - dt * 1.4); use = Math.sin(Math.min(1, (1 - s.use) * 1.5) * Math.PI * 0.5) * (s.use > 0.15 ? 1 : s.use / 0.15); }
    const torch = p.torchOn ? 1 : 0;
    s.torch += (torch - s.torch) * Math.min(1, dt * 10);
    const itemUp = holdingItem ? 1 - s.warmHands * 0.9 : 0;
    const hx = 0.24 + bx + s.sway[0] - use * 0.2 - s.torch * 0.08, hy = -0.33 + by + s.sway[1] + use * 0.2 - (1 - itemUp) * 0.6 - swapDrop - hide + Math.sin(performance.now() * 0.03) * 0.01 * (s.use > 0 ? 1 : 0), hz = -0.5 + use * 0.22 - s.torch * 0.1;
    this.held.position.set(hx, hy, hz);
    this.held.rotation.set(-0.15 - use * 0.9 * (s.useKind === 'drink' ? 1.4 : 0.6) + s.torch * 1.2, -0.5 + use * 0.4 - s.torch * 0.4, 0.1 + use * 0.3);
    // ---------------- compass ----------------
    const cu = s.compass;
    this.compass.position.set(-0.21 + bx * 0.5 + s.sway[0], -0.66 + cu * 0.34 + by + s.sway[1] - hide, -0.5);
    this.compass.rotation.set(-0.65, 0.12, 0.05);
    this.compass.visible = cu > 0.02;
    if (p.needle != null) {
      const nd = this.compass.userData.needle, gl = this.compass.userData.goal;
      nd.rotation.z += angleDiff(nd.rotation.z, p.needle) * Math.min(1, dt * 8) + Math.sin(performance.now() * 0.004) * 0.004;
      gl.visible = p.goal != null; if (p.goal != null) gl.rotation.z += angleDiff(gl.rotation.z, p.goal) * Math.min(1, dt * 6);
    }
    // ---------------- hands ----------------
    const [hl, hr] = this.hands;
    const W = s.warmHands;
    // right hand: on shovel grip, or holding item
    if (!holdingItem) {
      this.handlePoint(0.6 * L, _v);
      hr.position.copy(_v); hr.quaternion.copy(sv.quaternion).multiply(_q.setFromEuler(_e.set(Math.PI / 2 + 0.3, 0, 0)));
    } else {
      hr.position.set(hx + 0.02, hy - 0.04, hz + 0.08); hr.rotation.set(0.2 + this.held.rotation.x * 0.5, -0.3, -0.25);
    }
    // left hand: shovel lower handle / compass / free
    if (cu > 0.5) {
      hl.position.set(this.compass.position.x + 0.02, this.compass.position.y - 0.07, this.compass.position.z + 0.06); hl.rotation.set(-0.9, 0.2, 0.3);
    } else if (!holdingItem) {
      this.handlePoint(0.3 * L, _v);
      hl.position.copy(_v); hl.quaternion.copy(sv.quaternion).multiply(_q.setFromEuler(_e.set(Math.PI / 2 + 0.3, 0, 0.3)));
    } else {
      hl.position.set(-0.3 + bx, -0.95 - hide, -0.45); hl.rotation.set(0.2, 0.2, 0.2);
    }
    // warming hands over fire: both hands forward, palms down, gentle rub
    if (W > 0.01) {
      const rub = Math.sin(performance.now() * 0.012) * 0.03;
      const wl = V(-0.13 + rub, -0.32 + by, -0.5), wr = V(0.13 - rub, -0.32 + by, -0.5);
      hl.position.lerp(wl, W); hr.position.lerp(wr, W);
      _q.setFromEuler(_e.set(-0.25, 0.25, 0.15)); hl.quaternion.slerp(_q, W);
      _q.setFromEuler(_e.set(-0.25, -0.25, -0.15)); hr.quaternion.slerp(_q, W);
    }
    // sleeves: from shoulder to wrist
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i], sl = this.sleeves[i];
      _v.set(0, 0, 0.1).applyQuaternion(h.quaternion).add(h.position); // wrist
      sl.position.copy(_v);
      _v2.copy(this.shoulders[i]); _v2.y -= hide;
      sl.lookAt(_v2);
      sl.scale.set(1, 1, _v.distanceTo(_v2));
    }
    // lighting follow environment
    const li = p.light || {};
    this.hemi.intensity = (li.hemiI ?? 1) * 1.1 + 0.15; if (li.hemiColor) this.hemi.color.copy(li.hemiColor);
    this.dir.intensity = (li.sunI ?? 1.5) * 0.7;
    this.warm.intensity = (p.fireWarm || 0) * 2.5 + s.torch * 1.5;
    this.head.intensity = p.flashlight ? 1.2 : 0;
  }
  handlePoint(d, out) { return out.set(0, d, 0).applyQuaternion(this.shovel.quaternion).add(this.shovel.position); }
  // world position of the blowtorch nozzle (for flame particles)
  nozzleWorld(mainCam, out) {
    out.set(0, 0.3, 0.17).multiplyScalar(1.5).applyEuler(this.held.rotation).add(this.held.position);
    return mainCam.localToWorld(out);
  }
  setAspect(a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }
}
