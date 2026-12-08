# Cold Case Crew — The Great Snowed-In Getaway

A first-person co-op snow-survival escape game for the browser (CrazyGames-ready).
A crew of loveable little crooks wakes up in their hideout to find the whole village of
Frostbury buried under snow. Dig tunnels, scavenge supplies, keep warm by fires, crack the
clue notes, repair the ranger radio, call for a helicopter, and get the crew out — solo with
AI crewmates or with up to 4 players.

## Build & run

```bash
npm install
npm run build      # bundles src/ into dist/
npm run serve      # http://localhost:8080
```

Upload the contents of `dist/` (index.html, game.js, style.css, fonts/) to CrazyGames as an HTML5 game.

## CrazyGames SDK (v3)

`src/sdk.js` wraps the SDK with safe fallbacks when it is not available:
loadingStart/Stop, gameplayStart/Stop (on pause, menus, map, death screens), happytime on
escape, midgame ads between cases, rewarded ads (thaw out, double loot), invite links and the
invite button for co-op rooms (`roomId` invite param), mute/chat settings, user name and cloud
data for the save profile.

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
