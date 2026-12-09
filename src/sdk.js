// CrazyGames SDK v3 wrapper. Every call is guarded so the game also runs without the SDK
// (local dev, ad-blockers, other portals). Docs: https://docs.crazygames.com/sdk/
const S = { sdk: null, ready: false, env: 'none', gameplay: false, settings: { muteAudio: false, disableChat: false }, listeners: [], adPlaying: false, dataOff: false };

function dataErr(e) {
  const code = e && (e.code || e.message);
  if (code && String(code).includes('dataModuleDisabled')) { S.dataOff = true; console.warn('[sdk] data module disabled - enable "Progress Save: CrazyGames SDK data module" in the submission'); }
  else console.warn('[sdk] data error', e);
}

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

  // ---- data ----
  // On CrazyGames all progress goes through the SDK data module only (it keeps guests in its own
  // localStorage and syncs logged-in players to their account; the page reloads on login/logout).
  // Plain localStorage is used only where there is no SDK (local dev, the preview build), or if the
  // portal has the data module switched off (dataModuleDisabled) so progress is never lost.
  get cloudSave() { return S.ready && !!S.sdk.data && !S.dataOff; },
  getItem(k) {
    if (this.cloudSave) { try { return S.sdk.data.getItem(k); } catch (e) { dataErr(e); } }
    try { return localStorage.getItem(k); } catch (e) { return null; }
  },
  setItem(k, v) {
    if (this.cloudSave) { try { S.sdk.data.setItem(k, v); return; } catch (e) { dataErr(e); } }
    try { localStorage.setItem(k, v); } catch (e) { }
  },
  // 'desktop' | 'tablet' | 'mobile' from CrazyGames device detection (null without the SDK)
  get deviceType() { try { return (S.ready && S.sdk.user && S.sdk.user.systemInfo && S.sdk.user.systemInfo.device && S.sdk.user.systemInfo.device.type) || null; } catch (e) { return null; } },
};
