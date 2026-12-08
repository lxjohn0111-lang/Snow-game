// CrazyGames SDK v3 wrapper. Every call is guarded so the game also runs without the SDK
// (local dev, ad-blockers, other portals). Docs: https://docs.crazygames.com/sdk/
const S = { sdk: null, ready: false, env: 'none', gameplay: false, settings: { muteAudio: false, disableChat: false }, listeners: [], adPlaying: false };

function cg() { return (typeof window !== 'undefined' && window.CrazyGames && window.CrazyGames.SDK) || null; }

export const SDK = {
  get available() { return S.ready; },
  get env() { return S.env; },
  get settings() { return S.settings; },
  get adPlaying() { return S.adPlaying; },

  async init() {
    const sdk = cg();
    if (!sdk) return false;
    try {
      await Promise.race([sdk.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('sdk timeout')), 6000))]);
      S.sdk = sdk; S.ready = true; S.env = sdk.environment || 'crazygames';
      try {
        const st = sdk.game.settings; if (st) Object.assign(S.settings, st);
        sdk.game.addSettingsChangeListener && sdk.game.addSettingsChangeListener((ns) => { Object.assign(S.settings, ns); S.listeners.forEach(f => f(S.settings)); });
      } catch (e) { /* ignore */ }
      return true;
    } catch (e) { console.warn('[sdk] init failed', e); return false; }
  },
  onSettings(f) { S.listeners.push(f); },

  loadingStart() { try { S.ready && S.sdk.game.loadingStart(); } catch (e) { } },
  loadingStop() { try { S.ready && S.sdk.game.loadingStop(); } catch (e) { } },
  gameplayStart() { if (S.gameplay) return; S.gameplay = true; try { S.ready && S.sdk.game.gameplayStart(); } catch (e) { } },
  gameplayStop() { if (!S.gameplay) return; S.gameplay = false; try { S.ready && S.sdk.game.gameplayStop(); } catch (e) { } },
  happytime() { try { S.ready && S.sdk.game.happytime(); } catch (e) { } },

  // type: 'midgame' | 'rewarded'. Resolves true when a rewarded ad finished (or when no SDK: dev grant).
  ad(type, hooks = {}) {
    return new Promise((resolve) => {
      if (!S.ready) { resolve(type === 'rewarded'); return; }
      let done = false;
      const fin = (ok) => { if (done) return; done = true; S.adPlaying = false; hooks.end && hooks.end(); resolve(ok); };
      try {
        S.sdk.ad.requestAd(type, {
          adStarted: () => { S.adPlaying = true; hooks.start && hooks.start(); },
          adFinished: () => fin(true),
          adError: (err) => { console.warn('[sdk] ad error', err); fin(false); },
        });
      } catch (e) { fin(false); }
      setTimeout(() => fin(false), 90000);
    });
  },
  async hasAdblock() { try { return S.ready ? await S.sdk.ad.hasAdblock() : false; } catch (e) { return false; } },

  // ---- multiplayer invites ----
  inviteParam(name) {
    try { if (S.ready) { const v = S.sdk.game.getInviteParam(name); if (v) return v; } } catch (e) { }
    try { return new URLSearchParams(location.search).get(name); } catch (e) { return null; }
  },
  inviteLink(params) {
    try { if (S.ready) return S.sdk.game.inviteLink(params); } catch (e) { }
    const u = new URL(location.href); for (const k in params) u.searchParams.set(k, params[k]); return u.toString();
  },
  showInviteButton(params) { try { if (S.ready) return S.sdk.game.showInviteButton(params); } catch (e) { } return null; },
  hideInviteButton() { try { S.ready && S.sdk.game.hideInviteButton(); } catch (e) { } },
  get isInstantMultiplayer() { try { return !!(S.ready && S.sdk.game.isInstantMultiplayer); } catch (e) { return false; } },

  // ---- user ----
  async user() {
    try { if (S.ready && S.sdk.user && S.sdk.user.isUserAccountAvailable) return await S.sdk.user.getUser(); } catch (e) { }
    return null;
  },

  // ---- data (cloud save when logged in, local otherwise) ----
  getItem(k) {
    try { if (S.ready && S.sdk.data) { const v = S.sdk.data.getItem(k); if (v != null) return v; } } catch (e) { }
    try { return localStorage.getItem(k); } catch (e) { return null; }
  },
  setItem(k, v) {
    try { if (S.ready && S.sdk.data) S.sdk.data.setItem(k, v); } catch (e) { }
    try { localStorage.setItem(k, v); } catch (e) { }
  },
};
