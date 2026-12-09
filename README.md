# Cold Case Crew — The Great Snowed-In Getaway

A first-person co-op snow-survival escape game for the browser (CrazyGames-ready).
A crew of loveable little crooks wakes up in their hideout to find the whole village of
Frostbury buried under snow. Dig tunnels, scavenge supplies, keep warm by fires, crack the
clue notes, repair the ranger radio, call for a helicopter, and get the crew out — solo with
AI crewmates or with up to 4 players.

## First case: interactive tutorial

New players start with a picture-first tutorial (`src/ui/tutorial.js`): a goal card (find clues → fix the radio →
fly away), then one step at a time — look, walk, search the crate, grab the loot, open the door, dig, tunnel out,
dig up to the surface, compass — each shown as the key / mouse button / touch button to press plus a few words,
with a bouncing marker on the thing to use and a tick when it's done. Short tips pop up when you get cold or hungry
during the first case. Skip with Enter (✕ on touch); replay from *How to play → Play the tutorial*.

## Digging

Each swing digs a body-sized tunnel (about 2 m wide and tall) from you to just past where the shovel lands:
level when you look ahead, a ramp when you look up or down, a shaft when you look straight up or down. Hold the
dig button and walk to plow through snow at walking pace; knee-high drifts are stepped over automatically.

## Build & run

```bash
npm install
npm run build      # bundles src/ into dist/
npm run serve      # http://localhost:8080
```

For CrazyGames, run `npm run pack:crazygames`. It writes `crazygames-upload/cold-case-crew-crazygames.zip`,
which holds one self-contained `index.html` (code, styles and font inlined; only the CrazyGames SDK script is loaded
from CrazyGames). Upload that zip. The same folder has the store preview videos (landscape 1920×1080 and portrait
1080×1620) and the description and controls text in `STORE-TEXT.md`.

## CrazyGames SDK (v3)

`src/sdk.js` wraps the SDK with safe fallbacks when it is not available:
loadingStart/Stop, gameplayStart/Stop (on pause, menus, map, death screens), happytime on
escape, midgame ads between cases, rewarded ads (thaw out, double loot), invite links and the
invite button for co-op rooms (`roomId` invite param), mute/chat settings, user name, and the
**data module** for the save profile: on CrazyGames all progress (coins, XP, characters, perks, achievements,
settings) is read and written only through `CrazyGames.SDK.data`, so it syncs to the player's account. Plain
localStorage is used only without the SDK. Select *Progress Save → Data Module* in the submission. Mobile
controls and quality follow the SDK's device detection (`systemInfo.device.type`).

## Multiplayer

Up to 4 players, host-relayed over WebRTC (PeerJS). "Play with friends" hosts a room and
shows an invite link; friends who open it join the running case directly. For local testing,
add `?net=bc` to use a BroadcastChannel transport between tabs of the same browser.

## Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move / look | WASD + mouse | left stick + drag |
| Dig / use item | Left click | ⛏ |
| Pack snow | Right click | ❄ |
| Interact (hold to search/rescue) | E | E |
| Jump / run | Space / Shift | ⤒ / 🏃 |
| Items | 1–4, wheel, Q | tap slot |
| Compass / map / flashlight | C / M / F | 🧭 🗺 🔦 |
| Give/drop, crew command, chat | G, H, T | — |

## Layout

- `src/world/` voxel snow (Surface Nets meshing, diggable), village generator, props, sky & weather
- `src/chars/` 42 individually designed characters, rig & animation, faces, portraits
- `src/game.js` game loop, objectives, events, helicopter, network sync
- `src/bots.js` AI crewmates · `src/player.js` controller & survival · `src/viewmodel.js` first-person hands
- `src/ui/` HUD, map, menus · `src/audio.js` procedural audio · `src/save.js` progression
