// Item definitions, loot tables and procedural 3D item models (also rendered to hotbar icons).
import * as THREE from 'three';
import { MeshBuilder } from './world/builder.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// kind: food | drink | warm | med | fire | tool | gear | key | valuable
export const ITEMS = {
  chips: { name: 'Crunchy Chips', kind: 'food', hunger: 22, desc: 'Loud. Salty. Perfect.' },
  beans: { name: 'Canned Beans', kind: 'food', hunger: 36, desc: 'Cold beans. Still beans.' },
  choco: { name: 'Chocolate Bar', kind: 'food', hunger: 16, health: 6, desc: 'Emergency happiness.' },
  sandwich: { name: 'Squished Sandwich', kind: 'food', hunger: 30, desc: 'Sat on. Still good.' },
  noodles: { name: 'Instant Noodles', kind: 'food', hunger: 30, warmth: 8, desc: 'Crunchy mode activated.' },
  cheese: { name: 'Cheese Wheel', kind: 'food', hunger: 45, health: 8, desc: 'An entire wheel. Respect.' },
  cookies: { name: 'Cookie Tin', kind: 'food', hunger: 26, health: 4, desc: 'Not sewing supplies. Real cookies!' },
  pickles: { name: 'Pickle Jar', kind: 'food', hunger: 18, desc: 'Sour power.' },
  apple: { name: 'Frozen Apple', kind: 'food', hunger: 12, warmth: -4, desc: 'Apple-flavoured ice.' },
  soda: { name: 'Fizzy Soda', kind: 'drink', hunger: 8, warmth: -6, health: 4, desc: 'Brain freeze included.' },
  milk: { name: 'Milk Bottle', kind: 'drink', hunger: 14, health: 10, desc: 'Strong bones for digging.' },
  cocoa: { name: 'Hot Cocoa Thermos', kind: 'drink', hunger: 10, warmth: 50, health: 6, rare: true, desc: 'Liquid hug.' },
  tea: { name: 'Thermos of Tea', kind: 'drink', warmth: 36, hunger: 4, desc: 'Steamy and soothing.' },
  hotsauce: { name: 'Ghost Pepper Sauce', kind: 'warm', warmth: 42, hunger: 3, fireBreath: true, desc: 'Turns you into a dragon. Briefly.' },
  handwarmer: { name: 'Hand Warmer', kind: 'warm', warmth: 18, buff: 60, desc: 'Cold drain halved for 60s.' },
  medkit: { name: 'First Aid Kit', kind: 'med', health: 60, desc: 'Plasters for everything.' },
  bandage: { name: 'Bandage', kind: 'med', health: 25, desc: 'Wrap it up.' },
  wood: { name: 'Firewood', kind: 'fire', stack: 4, desc: 'Build or feed a campfire.' },
  matches: { name: 'Matches', kind: 'fire', uses: 3, desc: 'Light a fire (3 uses).' },
  blowtorch: { name: 'Blowtorch', kind: 'tool', uses: 100, rare: true, desc: 'Melts snow, lights fires, warms friends.' },
  fuel: { name: 'Fuel Canister', kind: 'fire', desc: 'Refills a blowtorch or super-fuels a fire.' },
  flare: { name: 'Signal Flare', kind: 'fire', rare: true, desc: 'Instantly lights beacons and fires.' },
  bigshovel: { name: 'Big Shovel', kind: 'gear', rare: true, desc: 'Dig faster and wider. Equipped!' },
  scarf: { name: 'Wool Scarf', kind: 'gear', cold: 0.15, desc: '-15% cold. Equipped!' },
  earmuffs: { name: 'Fluffy Earmuffs', kind: 'gear', cold: 0.1, desc: '-10% cold. Equipped!' },
  socks: { name: 'Wool Socks', kind: 'gear', cold: 0.1, desc: '-10% cold. Equipped!' },
  backpack: { name: 'Backpack', kind: 'gear', slots: 1, rare: true, desc: '+1 pocket slot. Equipped!' },
  antenna: { name: 'Radio Antenna', kind: 'key', part: true, desc: 'Part of the rescue radio.' },
  battery: { name: 'Radio Battery', kind: 'key', part: true, desc: 'Part of the rescue radio.' },
  crystal: { name: 'Tuning Crystal', kind: 'key', part: true, desc: 'Part of the rescue radio.' },
  clue: { name: 'Clue Note', kind: 'key', desc: 'A digit of the rescue frequency.' },
  gnome: { name: 'Golden Gnome', kind: 'valuable', value: 60, rare: true, desc: 'Worth 60 Loot if you escape with it.' },
  duck: { name: 'Rubber Duck', kind: 'valuable', value: 15, desc: 'Worth 15 Loot. Squeaks.' },
  globe: { name: 'Snow Globe', kind: 'valuable', value: 30, desc: 'Worth 30 Loot. Ironic.' },
  clock: { name: 'Cuckoo Clock', kind: 'valuable', value: 40, desc: 'Worth 40 Loot.' },
  trophy: { name: 'Bowling Trophy', kind: 'valuable', value: 35, desc: 'Worth 35 Loot.' },
  record: { name: 'Vinyl Record', kind: 'valuable', value: 25, desc: 'Worth 25 Loot.' },
  teddy: { name: 'Teddy Bear', kind: 'valuable', value: 20, desc: 'Worth 20 Loot. Very huggable.' },
  coinjar: { name: 'Coin Jar', kind: 'valuable', value: 45, desc: 'Worth 45 Loot. Jingly.' },
  painting: { name: 'Tiny Painting', kind: 'valuable', value: 55, rare: true, desc: 'Worth 55 Loot. Very fancy.' },
};
for (const [id, it] of Object.entries(ITEMS)) it.id = id;

export const LOOT = {
  starter: { n: [3, 3], fixed: ['matches', 'chips', 'wood'] },
  fridge: { n: [1, 3], t: [['soda', 3], ['milk', 3], ['cheese', 1], ['pickles', 2], ['sandwich', 2], ['apple', 2], ['hotsauce', 2]] },
  cupboard: { n: [1, 3], t: [['beans', 3], ['chips', 3], ['choco', 2], ['noodles', 2], ['cookies', 2], ['matches', 2], ['tea', 1.2], ['bandage', 1], ['duck', 0.8], ['record', 0.6]] },
  wardrobe: { n: [1, 2], t: [['scarf', 1], ['earmuffs', 1], ['socks', 1], ['handwarmer', 3], ['teddy', 1.5], ['clock', 1], ['medkit', 1], ['backpack', 0.6]] },
  crate: { n: [1, 2], t: [['wood', 4], ['beans', 2], ['fuel', 1], ['matches', 1.2], ['gnome', 0.4], ['chips', 1]] },
  shelf: { n: [2, 3], t: [['chips', 3], ['beans', 3], ['soda', 3], ['choco', 3], ['cookies', 2], ['noodles', 2], ['hotsauce', 2], ['cocoa', 1]] },
  toolbox: { n: [1, 2], t: [['matches', 2], ['fuel', 2], ['blowtorch', 1], ['flare', 1.5], ['bigshovel', 0.8], ['wood', 1]] },
  desk: { n: [1, 2], t: [['record', 2], ['globe', 2], ['coinjar', 1], ['choco', 2], ['tea', 1], ['flare', 0.6], ['painting', 0.4]] },
  locker: { n: [1, 3], t: [['medkit', 2], ['flare', 2], ['handwarmer', 2], ['cocoa', 1], ['scarf', 1], ['bandage', 1]] },
  woodpile: { n: [2, 3], fixed: ['wood', 'wood', 'wood'] },
  woodbox: { n: [1, 2], t: [['wood', 5], ['matches', 1]] },
  register: { n: [1, 2], t: [['coinjar', 2], ['gnome', 1], ['trophy', 1], ['duck', 1]] },
  bench: { n: [1, 2], t: [['blowtorch', 1.2], ['fuel', 2], ['matches', 1], ['flare', 1], ['bigshovel', 0.6]] },
  mailbag: { n: [1, 2], t: [['globe', 1], ['teddy', 1], ['record', 1], ['painting', 0.6], ['choco', 1], ['cookies', 1]] },
  board: { n: [0, 1], t: [['handwarmer', 1], ['matches', 1]] },
};

export function rollLoot(kind, rng) {
  const L = LOOT[kind] || LOOT.cupboard;
  const n = rng.int(L.n[0], L.n[1]);
  if (L.fixed) return L.fixed.slice(0, n);
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng.weighted(L.t));
  return out;
}

// ------------------- 3D models -------------------
function labelTex(draw, w = 256, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const texCache = {};
function lt(key, draw, w, h) { return texCache[key] || (texCache[key] = labelTex(draw, w, h)); }
function txtLabel(bg, fg, text, stripe) {
  return lt('lbl' + bg + fg + text, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (stripe) { g.fillStyle = stripe; g.fillRect(0, h * 0.15, w, h * 0.12); g.fillRect(0, h * 0.73, w, h * 0.12); }
    g.font = `${h * 0.36}px "Lilita One", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = fg; g.fillText(text, w * 0.25, h / 2); g.fillText(text, w * 0.75, h / 2);
  });
}
const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.6 }, o));
function mesh(g, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = [1, 1, 1]) { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(...s); m.castShadow = true; return m; }
function bottle(group, glassCol, label, capCol, h = 0.3) {
  const glass = M({ color: glassCol, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.8 });
  group.add(mesh(new THREE.CylinderGeometry(0.055, 0.058, h * 0.6, 20), glass, 0, h * 0.3, 0));
  group.add(mesh(new THREE.SphereGeometry(0.056, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, h * 0.6, 0));
  group.add(mesh(new THREE.CylinderGeometry(0.022, 0.03, h * 0.28, 14), glass, 0, h * 0.72, 0));
  group.add(mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 14), M({ color: capCol, roughness: 0.4 }), 0, h * 0.87, 0));
  if (label) group.add(mesh(new THREE.CylinderGeometry(0.059, 0.059, h * 0.28, 20, 1, true), M({ map: label }), 0, h * 0.3, 0));
}
function can(group, label, r = 0.065, h = 0.13) {
  const metal = M({ color: '#c9ced6', roughness: 0.3, metalness: 0.8 });
  group.add(mesh(new THREE.CylinderGeometry(r, r, h, 22), metal, 0, h / 2, 0));
  group.add(mesh(new THREE.CylinderGeometry(r + 0.002, r + 0.002, h * 0.78, 22, 1, true), M({ map: label }), 0, h / 2, 0));
}

export function itemModel(id) {
  const g = new THREE.Group();
  switch (id) {
    case 'chips': {
      const lab = lt('chips', (c, w, h) => { c.fillStyle = '#e63b2e'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(w / 2, h * 0.58, h * 0.3, 0, 7); c.fill(); c.fillStyle = '#ffffff'; c.font = `${h * 0.2}px "Lilita One"`; c.textAlign = 'center'; c.fillText('CRUNCH', w / 2, h * 0.22); c.fillStyle = '#e8a33a'; for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(w / 2 - 30 + i * 15, h * 0.6, 12, 8, i, 0, 7); c.fill(); } }, 128, 160);
      const geo = new RoundedBoxGeometry(0.2, 0.26, 0.07, 4, 0.03);
      const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) * (1 - Math.pow(Math.abs(y) / 0.13, 4) * 0.8)); }
      geo.computeVertexNormals();
      g.add(mesh(geo, M({ map: lab, roughness: 0.35, metalness: 0.2 }), 0, 0.13, 0));
      g.add(mesh(new THREE.BoxGeometry(0.21, 0.02, 0.02), M({ color: '#c92e22' }), 0, 0.265, 0));
      break;
    }
    case 'beans': can(g, txtLabel('#c0392b', '#fff', 'BEANS', '#f1c40f')); break;
    case 'pickles': {
      const glass = M({ color: '#bfe8c0', roughness: 0.05, transparent: true, opacity: 0.6 });
      g.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 20), glass, 0, 0.08, 0));
      for (let i = 0; i < 5; i++) g.add(mesh(new THREE.CapsuleGeometry(0.02, 0.08, 4, 8), M({ color: '#4f8a2f' }), Math.cos(i * 1.3) * 0.035, 0.08, Math.sin(i * 1.3) * 0.035, 0, 0, 0.2));
      g.add(mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.03, 20), M({ color: '#d4a537', metalness: 0.6, roughness: 0.3 }), 0, 0.17, 0));
      break;
    }
    case 'choco': {
      const lab = lt('choco', (c, w, h) => { c.fillStyle = '#6b2fa8'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd23f'; c.font = `${h * 0.4}px "Lilita One"`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('YUM', w / 2, h / 2); });
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.025, 0.09), M({ map: lab }), 0, 0.03, 0));
      g.add(mesh(new THREE.BoxGeometry(0.07, 0.027, 0.091), M({ color: '#5a3020', roughness: 0.4 }), 0.075, 0.03, 0));
      break;
    }
    case 'sandwich': {
      g.add(mesh(new RoundedBoxGeometry(0.17, 0.035, 0.15, 2, 0.015), M({ color: '#e8c27a' }), 0, 0.02, 0));
      g.add(mesh(new RoundedBoxGeometry(0.175, 0.02, 0.155, 2, 0.008), M({ color: '#4cae4c' }), 0, 0.045, 0));
      g.add(mesh(new RoundedBoxGeometry(0.16, 0.018, 0.14, 2, 0.008), M({ color: '#f2c94c' }), 0, 0.06, 0));
      g.add(mesh(new RoundedBoxGeometry(0.17, 0.035, 0.15, 2, 0.015), M({ color: '#e8c27a' }), 0, 0.085, 0));
      break;
    }
    case 'noodles': {
      g.add(mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.13, 20), M({ map: txtLabel('#ffffff', '#c0392b', 'RAMEN', '#c0392b') }), 0, 0.065, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.077, 0.077, 0.01, 20), M({ color: '#d8d8d8', metalness: 0.6, roughness: 0.3 }), 0, 0.132, 0));
      break;
    }
    case 'cheese': {
      g.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 24, 1, false, 0, Math.PI * 1.7), M({ color: '#f5c542', roughness: 0.5 }), 0, 0.04, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.082, 24, 1, true, 0, Math.PI * 1.7), M({ color: '#c0392b', roughness: 0.4 }), 0, 0.04, 0));
      break;
    }
    case 'cookies': {
      g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 24), M({ map: txtLabel('#2e86c1', '#fff', 'COOKIES', '#f4f4f4'), metalness: 0.4, roughness: 0.35 }), 0, 0.035, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.02, 24), M({ color: '#2e86c1', metalness: 0.5, roughness: 0.3 }), 0, 0.075, 0));
      break;
    }
    case 'apple': {
      g.add(mesh(new THREE.SphereGeometry(0.06, 16, 12), M({ color: '#d63031', roughness: 0.3 }), 0, 0.06, 0, 0, 0, 0, [1, 0.9, 1]));
      g.add(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.04, 5), M({ color: '#5a3a26' }), 0, 0.125, 0));
      g.add(mesh(new THREE.SphereGeometry(0.063, 12, 8), M({ color: '#dff4ff', transparent: true, opacity: 0.35, roughness: 0.05 }), 0, 0.06, 0));
      break;
    }
    case 'soda': bottle(g, '#bfe6ff', txtLabel('#ffffff', '#2e5fa8', 'FIZZ', '#2e5fa8'), '#1d1d22'); break;
    case 'milk': bottle(g, '#ffffff', txtLabel('#2e86c1', '#fff', 'MILK', null), '#2e86c1', 0.28); break;
    case 'cocoa': case 'tea': {
      const col = id === 'cocoa' ? '#c0392b' : '#27ae60';
      g.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 20), M({ color: col, roughness: 0.3, metalness: 0.3 }), 0, 0.13, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.06, 20), M({ color: '#d8d8d8', roughness: 0.25, metalness: 0.8 }), 0, 0.29, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.05, 20, 1, true), M({ map: txtLabel('#f4ecd2', '#5a3020', id === 'cocoa' ? 'COCOA' : 'TEA') }), 0, 0.15, 0));
      break;
    }
    case 'hotsauce': {
      const lab = lt('hot', (c, w, h) => { c.fillStyle = '#1d1d22'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff5a1f'; c.beginPath(); c.moveTo(w * 0.25, h * 0.85); c.quadraticCurveTo(w * 0.1, h * 0.4, w * 0.25, h * 0.1); c.quadraticCurveTo(w * 0.4, h * 0.4, w * 0.25, h * 0.85); c.fill(); c.beginPath(); c.moveTo(w * 0.75, h * 0.85); c.quadraticCurveTo(w * 0.6, h * 0.4, w * 0.75, h * 0.1); c.quadraticCurveTo(w * 0.9, h * 0.4, w * 0.75, h * 0.85); c.fill(); });
      bottle(g, '#c0170f', lab, '#1d1d22', 0.26);
      break;
    }
    case 'handwarmer': {
      g.add(mesh(new RoundedBoxGeometry(0.12, 0.16, 0.025, 3, 0.012), M({ map: txtLabel('#ff7a1a', '#fff', 'WARM') }), 0, 0.08, 0));
      break;
    }
    case 'medkit': {
      g.add(mesh(new RoundedBoxGeometry(0.22, 0.15, 0.08, 3, 0.02), M({ color: '#f4f4f4', roughness: 0.4 }), 0, 0.075, 0));
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.03, 0.082), M({ color: '#d63031' }), 0, 0.075, 0));
      g.add(mesh(new THREE.BoxGeometry(0.03, 0.1, 0.082), M({ color: '#d63031' }), 0, 0.075, 0));
      g.add(mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 14, Math.PI), M({ color: '#888' }), 0, 0.15, 0));
      break;
    }
    case 'bandage': {
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 18), M({ color: '#f4ecd2' }), 0, 0.05, 0, Math.PI / 2));
      g.add(mesh(new THREE.BoxGeometry(0.06, 0.005, 0.068), M({ color: '#f4ecd2' }), 0.05, 0.003, 0));
      break;
    }
    case 'wood': {
      for (let i = 0; i < 3; i++) {
        g.add(mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.32, 9), M({ color: i % 2 ? '#7a4c2a' : '#8a5a34', roughness: 0.9 }), (i - 1) * 0.09, 0.05 + (i === 1 ? 0.07 : 0), 0, 0, 0, Math.PI / 2));
        g.add(mesh(new THREE.CircleGeometry(0.05, 9), M({ color: '#d9b27c' }), (i - 1) * 0.09, 0.05 + (i === 1 ? 0.07 : 0), 0.161, 0, 0, 0));
      }
      g.rotation.y = 0.3;
      break;
    }
    case 'matches': {
      g.add(mesh(new THREE.BoxGeometry(0.12, 0.03, 0.08), M({ map: txtLabel('#c0392b', '#ffd23f', 'FIRE') }), 0, 0.015, 0));
      for (let i = 0; i < 3; i++) { g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.06, 5), M({ color: '#e2c28a' }), -0.03 + i * 0.02, 0.05, 0.01, 0.3)); g.add(mesh(new THREE.SphereGeometry(0.008, 6, 4), M({ color: '#c0392b' }), -0.03 + i * 0.02, 0.078, 0.019)); }
      break;
    }
    case 'blowtorch': {
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 18), M({ color: '#d63031', roughness: 0.35, metalness: 0.3 }), 0, 0.1, 0));
      g.add(mesh(new THREE.SphereGeometry(0.05, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), M({ color: '#d63031', roughness: 0.35, metalness: 0.3 }), 0, 0.2, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.07, 10), M({ color: '#c9ced6', metalness: 0.8, roughness: 0.3 }), 0, 0.26, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.18, 12), M({ color: '#c9ced6', metalness: 0.8, roughness: 0.3 }), 0, 0.3, 0.08, Math.PI / 2 - 0.4));
      g.add(mesh(new THREE.TorusGeometry(0.025, 0.008, 6, 12), M({ color: '#f2c230', metalness: 0.8 }), 0.05, 0.26, 0, 0, Math.PI / 2));
      break;
    }
    case 'fuel': {
      g.add(mesh(new RoundedBoxGeometry(0.16, 0.2, 0.08, 3, 0.02), M({ color: '#e67e22', roughness: 0.4 }), 0, 0.1, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 10), M({ color: '#1d1d22' }), 0.05, 0.22, 0));
      g.add(mesh(new THREE.TorusGeometry(0.035, 0.01, 6, 12, Math.PI), M({ color: '#1d1d22' }), -0.03, 0.2, 0));
      break;
    }
    case 'flare': {
      g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 12), M({ color: '#ff3b1f', roughness: 0.4 }), 0, 0.11, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.04, 12), M({ color: '#f4f4f4' }), 0, 0.2, 0));
      break;
    }
    case 'bigshovel': g.add(shovelModel(true)); break;
    case 'scarf': {
      g.add(mesh(new THREE.TorusGeometry(0.08, 0.035, 10, 20), M({ map: knit('#c0392b', '#f4f4f4') }), 0, 0.05, 0, Math.PI / 2));
      g.add(mesh(new RoundedBoxGeometry(0.06, 0.18, 0.02, 2, 0.008), M({ map: knit('#c0392b', '#f4f4f4') }), 0.07, 0.0, 0.03, 0.2, 0, 0.4));
      break;
    }
    case 'earmuffs': {
      g.add(mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 18, Math.PI), M({ color: '#ddd', roughness: 0.3 }), 0, 0.06, 0));
      for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.045, 12, 10), M({ color: '#ff8fb1', roughness: 1 }), s * 0.09, 0.06, 0, 0, 0, 0, [0.7, 1, 1]));
      break;
    }
    case 'socks': {
      for (const s of [-1, 1]) { g.add(mesh(new THREE.CapsuleGeometry(0.035, 0.12, 4, 10), M({ map: knit('#2e86c1', '#f4f4f4') }), s * 0.045, 0.09, 0)); g.add(mesh(new THREE.CapsuleGeometry(0.034, 0.06, 4, 10), M({ map: knit('#2e86c1', '#f4f4f4') }), s * 0.045, 0.03, 0.04, Math.PI / 2)); }
      break;
    }
    case 'backpack': {
      g.add(mesh(new RoundedBoxGeometry(0.2, 0.24, 0.1, 3, 0.04), M({ color: '#3f7f5a' }), 0, 0.12, 0));
      g.add(mesh(new RoundedBoxGeometry(0.14, 0.08, 0.04, 2, 0.015), M({ color: '#2f5f42' }), 0, 0.08, 0.06));
      break;
    }
    case 'antenna': {
      g.add(mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.04, 14), M({ color: '#2a2d33', metalness: 0.5 }), 0, 0.02, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.34, 8), M({ color: '#dfe3ea', metalness: 0.9, roughness: 0.2 }), 0, 0.2, 0));
      g.add(mesh(new THREE.SphereGeometry(0.018, 10, 8), M({ color: '#d63031' }), 0, 0.37, 0));
      break;
    }
    case 'battery': {
      g.add(mesh(new RoundedBoxGeometry(0.14, 0.16, 0.1, 3, 0.015), M({ color: '#2a2d33', roughness: 0.4 }), 0, 0.08, 0));
      g.add(mesh(new THREE.BoxGeometry(0.142, 0.05, 0.102), M({ color: '#f2c230' }), 0, 0.11, 0));
      for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.025, 10), M({ color: s > 0 ? '#d63031' : '#888', metalness: 0.5 }), s * 0.04, 0.17, 0));
      break;
    }
    case 'crystal': {
      g.add(mesh(new THREE.OctahedronGeometry(0.07, 0), M({ color: '#7fe0ff', roughness: 0.05, metalness: 0.2, emissive: '#1a6a8a', emissiveIntensity: 0.6 }), 0, 0.09, 0, 0, 0, 0, [0.8, 1.4, 0.8]));
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 12), M({ color: '#d4a537', metalness: 0.8, roughness: 0.3 }), 0, 0.015, 0));
      break;
    }
    case 'clue': {
      const lab = lt('note', (c, w, h) => { c.fillStyle = '#f4ecd2'; c.fillRect(0, 0, w, h); c.strokeStyle = '#9ab'; for (let y = 20; y < h; y += 16) { c.beginPath(); c.moveTo(6, y); c.lineTo(w - 6, y); c.stroke(); } c.fillStyle = '#c0392b'; c.font = `${h * 0.45}px "Lilita One"`; c.textAlign = 'center'; c.fillText('?', w / 2, h * 0.65); }, 96, 128);
      g.add(mesh(new THREE.BoxGeometry(0.15, 0.005, 0.2), M({ map: lab }), 0, 0.01, 0, 0, 0.2));
      g.children[0].material = [M({ color: '#f4ecd2' }), M({ color: '#f4ecd2' }), M({ map: lab }), M({ color: '#f4ecd2' }), M({ color: '#f4ecd2' }), M({ color: '#f4ecd2' })];
      break;
    }
    case 'gnome': {
      const gold = M({ color: '#f2c230', metalness: 0.9, roughness: 0.25 });
      g.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.1, 14), gold, 0, 0.05, 0));
      g.add(mesh(new THREE.SphereGeometry(0.05, 14, 10), gold, 0, 0.13, 0));
      g.add(mesh(new THREE.ConeGeometry(0.05, 0.12, 14), gold, 0, 0.22, 0));
      g.add(mesh(new THREE.ConeGeometry(0.035, 0.06, 10), gold, 0, 0.1, 0.035, Math.PI));
      break;
    }
    case 'duck': {
      const y = M({ color: '#ffd23f', roughness: 0.3 });
      g.add(mesh(new THREE.SphereGeometry(0.07, 16, 12), y, 0, 0.06, 0, 0, 0, 0, [1, 0.8, 1.2]));
      g.add(mesh(new THREE.SphereGeometry(0.045, 14, 10), y, 0, 0.13, 0.04));
      g.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), M({ color: '#ff7a1a' }), 0, 0.125, 0.085, 0, 0, 0, [1.3, 0.6, 1]));
      break;
    }
    case 'globe': {
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.05, 16), M({ color: '#7a4a2a' }), 0, 0.025, 0));
      g.add(mesh(new THREE.SphereGeometry(0.07, 18, 14), M({ color: '#cfeaff', transparent: true, opacity: 0.45, roughness: 0.02 }), 0, 0.11, 0));
      g.add(mesh(new THREE.ConeGeometry(0.03, 0.06, 8), M({ color: '#2f9e5a' }), 0, 0.1, 0));
      break;
    }
    case 'clock': {
      g.add(mesh(new THREE.BoxGeometry(0.14, 0.14, 0.06), M({ color: '#7a4a2a' }), 0, 0.09, 0));
      g.add(mesh(new THREE.ConeGeometry(0.11, 0.07, 4), M({ color: '#5a3420' }), 0, 0.19, 0, 0, Math.PI / 4));
      g.add(mesh(new THREE.CircleGeometry(0.045, 16), M({ color: '#f4ecd2' }), 0, 0.09, 0.031));
      break;
    }
    case 'trophy': {
      const gold = M({ color: '#f2c230', metalness: 0.9, roughness: 0.25 });
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.04, 0.1), M({ color: '#2a2d33' }), 0, 0.02, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.08, 8), gold, 0, 0.08, 0));
      g.add(mesh(new THREE.SphereGeometry(0.05, 16, 10), M({ color: '#1d1d22', roughness: 0.2 }), 0, 0.15, 0));
      break;
    }
    case 'record': {
      g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.006, 32), M({ color: '#111', roughness: 0.25 }), 0, 0.01, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 20), M({ color: '#c0392b' }), 0, 0.01, 0));
      break;
    }
    case 'teddy': {
      const b = M({ color: '#a8743f', roughness: 1 });
      g.add(mesh(new THREE.SphereGeometry(0.06, 14, 10), b, 0, 0.07, 0, 0, 0, 0, [1, 1.1, 0.9]));
      g.add(mesh(new THREE.SphereGeometry(0.048, 14, 10), b, 0, 0.16, 0));
      for (const s of [-1, 1]) { g.add(mesh(new THREE.SphereGeometry(0.018, 8, 6), b, s * 0.035, 0.2, 0)); g.add(mesh(new THREE.SphereGeometry(0.022, 8, 6), b, s * 0.06, 0.08, 0.02)); }
      g.add(mesh(new THREE.SphereGeometry(0.018, 8, 6), M({ color: '#e8c9a0' }), 0, 0.155, 0.042));
      break;
    }
    case 'coinjar': {
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 18), M({ color: '#dff4ff', transparent: true, opacity: 0.4, roughness: 0.05 }), 0, 0.07, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 18), M({ color: '#f2c230', metalness: 0.9, roughness: 0.35 }), 0, 0.05, 0));
      break;
    }
    case 'painting': {
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.15, 0.02), M({ color: '#d4a537', metalness: 0.7, roughness: 0.3 }), 0, 0.09, 0));
      g.add(mesh(new THREE.PlaneGeometry(0.16, 0.11), M({ map: lt('paint', (c, w, h) => { c.fillStyle = '#7fb3e0'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4f4f4'; c.beginPath(); c.moveTo(0, h); c.lineTo(w * 0.4, h * 0.3); c.lineTo(w * 0.7, h * 0.7); c.lineTo(w, h * 0.4); c.lineTo(w, h); c.fill(); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(w * 0.8, h * 0.2, 10, 0, 7); c.fill(); }, 128, 96) }), 0, 0.09, 0.011));
      break;
    }
    default: g.add(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), M({ color: '#888' }), 0, 0.06, 0));
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function knit(c1, c2) { return lt('knit' + c1 + c2, (c, w, h) => { for (let y = 0; y < h; y += 16) { c.fillStyle = (y / 16) % 2 ? c2 : c1; c.fillRect(0, y, w, 16); } for (let x = 0; x < w; x += 8) { c.fillStyle = 'rgba(0,0,0,0.15)'; c.fillRect(x, 0, 2, h); } }, 64, 64); }

// First-person / bot shovel (blade at the end of a wooden handle)
export function shovelModel(big = false) {
  const g = new THREE.Group();
  const wood = M({ color: '#a8743f', roughness: 0.7 });
  const L = big ? 1.05 : 0.95;
  g.add(mesh(new THREE.CylinderGeometry(0.022, 0.025, L, 10), wood, 0, L / 2, 0));
  g.add(mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 14), M({ color: '#2a2d33', roughness: 0.5 }), 0, L + 0.04, 0, 0, Math.PI / 2));
  const bladeMat = M({ color: big ? '#c0392b' : '#7d8794', roughness: 0.4, metalness: 0.35 });
  const bw = big ? 0.34 : 0.28, bh = big ? 0.32 : 0.27;
  const blade = new RoundedBoxGeometry(bw, bh, 0.03, 3, 0.012);
  const p = blade.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) + Math.pow(x / (bw / 2), 2) * 0.035 - (y < 0 ? 0 : 0)); }
  blade.computeVertexNormals();
  g.add(mesh(blade, bladeMat, 0, -bh / 2 + 0.02, 0.0));
  g.add(mesh(new THREE.BoxGeometry(bw * 0.9, 0.015, 0.015), M({ color: '#5a6068', metalness: 0.6 }), 0, -bh + 0.06, 0.02));
  for (let i = -1; i <= 1; i++) g.add(mesh(new THREE.BoxGeometry(0.014, bh * 0.6, 0.012), M({ color: '#2a2d33' }), i * bw * 0.25, -bh * 0.45, 0.022));
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.08, 10), bladeMat, 0, 0.04, 0));
  return g;
}

// Hand-held compass (first person)
export function compassModel() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 32), M({ color: '#2f6fd0', roughness: 0.35, metalness: 0.2 }), 0, 0, 0, Math.PI / 2));
  g.add(mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 32), M({ color: '#2457a8', roughness: 0.3 }), 0, 0, 0.012));
  const face = lt('compassface', (c, w, h) => {
    c.fillStyle = '#f4f6fa'; c.beginPath(); c.arc(w / 2, h / 2, w / 2, 0, 7); c.fill();
    c.strokeStyle = '#b8c0cc'; c.lineWidth = 5; c.beginPath(); c.arc(w / 2, h / 2, w * 0.36, 0, 7); c.stroke();
    c.fillStyle = '#2a2d33'; c.font = `${w * 0.15}px "Lilita One"`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('N', w / 2, h * 0.12); c.fillText('S', w / 2, h * 0.88); c.fillText('E', w * 0.88, h / 2); c.fillText('W', w * 0.12, h / 2);
  }, 256, 256);
  g.add(mesh(new THREE.CircleGeometry(0.066, 32), M({ map: face, roughness: 0.5 }), 0, 0, 0.0155));
  g.add(mesh(new THREE.CircleGeometry(0.066, 32), M({ color: '#ffffff', transparent: true, opacity: 0.12, roughness: 0.02 }), 0, 0, 0.024));
  const needle = new THREE.Group(); needle.position.z = 0.019; g.add(needle);
  const nGeo = new THREE.ConeGeometry(0.012, 0.05, 4);
  const red = mesh(nGeo, M({ color: '#d63031', roughness: 0.4 }), 0, 0.025, 0); needle.add(red);
  const dark = mesh(nGeo, M({ color: '#2a2d33', roughness: 0.4 }), 0, -0.025, 0, 0, 0, Math.PI); needle.add(dark);
  const goal = new THREE.Group(); goal.position.z = 0.017; g.add(goal);
  goal.add(mesh(new THREE.ConeGeometry(0.008, 0.055, 4), M({ color: '#f2c230', roughness: 0.3, metalness: 0.6, emissive: '#6a4a00' }), 0, 0.035, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), M({ color: '#d4a537', metalness: 0.8 }), 0, 0, 0.021, Math.PI / 2));
  g.add(mesh(new THREE.TorusGeometry(0.018, 0.006, 6, 14), M({ color: '#2a2d33', metalness: 0.6 }), 0, 0.093, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.015, 8), M({ color: '#2a2d33' }), 0, 0.08, 0));
  g.userData = { needle, goal };
  return g;
}

// ------------- icon rendering -------------
const ICONS = {};
export function renderIcons(renderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a94a8, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 3, 4); scene.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  const size = 128;
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const px = new Uint8Array(size * size * 4);
  const prevTone = renderer.toneMapping;
  for (const id of Object.keys(ITEMS)) {
    const m = itemModel(id);
    if (id === 'bigshovel') m.scale.setScalar(0.32);
    scene.add(m);
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.y, s.z) * 0.62;
    cam.position.set(c.x + r * 1.5, c.y + r * 1.2, c.z + r * 2.6); cam.lookAt(c);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    scene.remove(m);
    // to canvas with chunky outline
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d');
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const si = ((size - 1 - y) * size + x) * 4, di = (y * size + x) * 4; for (let k = 0; k < 4; k++) img.data[di + k] = px[si + k]; }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = size; tmp.getContext('2d').putImageData(img, 0, 0);
    const sil = document.createElement('canvas'); sil.width = sil.height = size; const sg = sil.getContext('2d');
    sg.drawImage(tmp, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#2a2230'; sg.fillRect(0, 0, size, size);
    for (let a = 0; a < 16; a++) { const ang = a / 16 * Math.PI * 2; g.drawImage(sil, Math.cos(ang) * 4, Math.sin(ang) * 4); }
    g.drawImage(tmp, 0, 0);
    ICONS[id] = cv.toDataURL();
  }
  renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 1); renderer.toneMapping = prevTone;
  rt.dispose();
  return ICONS;
}
export function icon(id) { return ICONS[id] || ''; }
