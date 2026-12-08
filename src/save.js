// Player profile: currency, unlocked crooks, perks, stats, achievements, settings.
import { SDK } from './sdk.js';
import { ROSTER } from './chars/roster.js';

const KEY = 'ccc_profile_v1';

export const PERKS = {
  gloves: { name: 'Grippy Gloves', icon: '🧤', desc: 'Dig faster', max: 5, cost: [60, 120, 220, 360, 550], fx: l => `+${l * 8}% dig speed` },
  undies: { name: 'Thermal Undies', icon: '🩲', desc: 'Lose warmth slower', max: 5, cost: [80, 150, 260, 420, 650], fx: l => `-${l * 6}% cold` },
  belly: { name: 'Iron Belly', icon: '🥪', desc: 'Get hungry slower', max: 5, cost: [60, 120, 220, 360, 550], fx: l => `-${l * 7}% hunger` },
  snacks: { name: 'Snack Stash', icon: '🍫', desc: 'Start with extra goodies', max: 3, cost: [100, 250, 500], fx: l => `+${l} starting item${l > 1 ? 's' : ''}` },
  nose: { name: 'Lucky Nose', icon: '👃', desc: 'Find more loot', max: 5, cost: [90, 180, 300, 480, 720], fx: l => `+${l * 10}% bonus finds` },
  boots: { name: 'Sprint Boots', icon: '👢', desc: 'Run faster', max: 3, cost: [120, 260, 480], fx: l => `+${l * 5}% speed` },
};

export const ACHIEVEMENTS = [
  { id: 'first_escape', name: 'Out Cold', desc: 'Escape the village for the first time', reward: 100 },
  { id: 'full_crew', name: 'Nobody Left Behind', desc: 'Escape with the whole crew rescued', reward: 200 },
  { id: 'detective', name: 'Super Sleuth', desc: 'Find all 3 clues in one run', reward: 80 },
  { id: 'digger', name: 'Human Mole', desc: 'Dig 2,000 m³ of snow in total', reward: 150, stat: 'dug', goal: 2000 },
  { id: 'arsonist', name: 'Cozy Expert', desc: 'Light 50 fires in total', reward: 120, stat: 'fires', goal: 50 },
  { id: 'toasty', name: 'Friendly Fireplace', desc: 'Warm up a friend with a blowtorch', reward: 60 },
  { id: 'dragon', name: 'Spicy Dragon', desc: 'Breathe fire after eating ghost pepper sauce', reward: 60 },
  { id: 'hoarder', name: 'Sticky Fingers', desc: 'Escape with 200+ Loot in one run', reward: 150 },
  { id: 'speedrun', name: 'Snow Way!', desc: 'Escape in under 12 minutes', reward: 250 },
  { id: 'popsicle', name: 'Human Popsicle', desc: 'Get frozen solid', reward: 30 },
  { id: 'gnome', name: 'Gnome Sweet Gnome', desc: 'Escape carrying a Golden Gnome', reward: 100 },
  { id: 'collector', name: 'Usual Suspects', desc: 'Unlock 15 crooks', reward: 300 },
  { id: 'coop', name: 'Partners in Crime', desc: 'Escape together with another player', reward: 200 },
  { id: 'nightowl', name: 'Night Shift', desc: 'Survive until nightfall', reward: 80 },
  { id: 'eater', name: 'Bottomless Pit', desc: 'Eat 100 snacks in total', reward: 100, stat: 'eaten', goal: 100 },
];

export const RANKS = ['Rookie Crook', 'Pickpocket', 'Snow Sneak', 'Burglar', 'Frosty Fence', 'Safecracker', 'Ice Bandit', 'Blizzard Boss', 'Snow Kingpin', 'Legend of the Cold'];
export function rankFor(level) { return RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 3))]; }
export function xpFor(level) { return 200 + (level - 1) * 120; }

function defaults() {
  return {
    v: 1, coins: 150, xp: 0, level: 1,
    owned: ROSTER.filter(c => c.price === 0).map(c => c.id),
    selected: 'biscuit',
    perks: { gloves: 0, undies: 0, belly: 0, snacks: 0, nose: 0, boots: 0 },
    stats: { runs: 0, escapes: 0, dug: 0, fires: 0, eaten: 0, rescued: 0, frozen: 0, loot: 0, bestTime: 0, clues: 0, playTime: 0 },
    ach: {},
    settings: { sens: 1, invert: false, fov: 75, quality: 'auto', master: 0.8, music: 0.5, sfx: 0.9, fps: false, bob: true },
    name: '', tutorialDone: false, daily: { day: '', streak: 0 },
  };
}

export const Profile = {
  data: defaults(),
  load() {
    try {
      const raw = SDK.getItem(KEY);
      if (raw) {
        const p = JSON.parse(raw);
        const d = defaults();
        this.data = Object.assign(d, p);
        this.data.perks = Object.assign(d.perks, p.perks || {});
        this.data.stats = Object.assign(d.stats, p.stats || {});
        this.data.settings = Object.assign(d.settings, p.settings || {});
        for (const c of ROSTER) if (c.price === 0 && !this.data.owned.includes(c.id)) this.data.owned.push(c.id);
        if (!this.data.owned.includes(this.data.selected)) this.data.selected = 'biscuit';
      }
    } catch (e) { console.warn('profile load failed', e); }
    return this.data;
  },
  save() { try { SDK.setItem(KEY, JSON.stringify(this.data)); } catch (e) { } },
  addCoins(n) { this.data.coins += Math.round(n); this.save(); },
  // returns number of level-ups
  addXP(n) {
    const d = this.data; d.xp += Math.round(n); let ups = 0;
    while (d.xp >= xpFor(d.level)) { d.xp -= xpFor(d.level); d.level++; ups++; d.coins += 50 + d.level * 10; }
    this.save(); return ups;
  },
  perkLevel(id) { return this.data.perks[id] || 0; },
  // unlock achievement -> returns def if newly unlocked
  unlock(id) {
    if (this.data.ach[id]) return null;
    const a = ACHIEVEMENTS.find(a => a.id === id); if (!a) return null;
    this.data.ach[id] = Date.now(); this.data.coins += a.reward; this.save();
    return a;
  },
  checkStatAchievements() {
    const out = [];
    for (const a of ACHIEVEMENTS) if (a.stat && !this.data.ach[a.id] && this.data.stats[a.stat] >= a.goal) { const r = this.unlock(a.id); if (r) out.push(r); }
    if (this.data.owned.length >= 15) { const r = this.unlock('collector'); if (r) out.push(r); }
    return out;
  },
  // daily login streak bonus; returns coins granted (0 if already claimed today)
  claimDaily() {
    const today = new Date().toISOString().slice(0, 10);
    const d = this.data.daily;
    if (d.day === today) return 0;
    const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    d.streak = d.day === y ? Math.min(7, d.streak + 1) : 1;
    d.day = today;
    const bonus = 40 + d.streak * 20;
    this.data.coins += bonus; this.save();
    return bonus;
  },
};
