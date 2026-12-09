# Cold Case Crew: CrazyGames submission text

Copy each block into the matching field of the CrazyGames submission form.

---

## Game name

Cold Case Crew

---

## Short description (one line)

Dig through a snowed-in village, rescue your crew of loveable crooks and call a helicopter before you all freeze!

---

## Description

A freak blizzard has buried the little mountain village of Frostbury, right while your crew of loveable crooks was lying low in their hideout. Grab a shovel and dig your way out!

Carve tunnels through metres of snow, break into buried houses and scavenge food, firewood and loot. The cold is your real enemy. Warm up by campfires and stoves, get under cover before the next blizzard hits, and keep an eye on your health, hunger and warmth bars.

Track down the clue notes to crack the rescue frequency. Find the missing radio parts and fix the ranger radio, then call for help. Clear the helipad, light all four beacons and climb the ladder when the helicopter comes in to land. Don't leave anyone behind: your crewmates are trapped around the village, and every crook you rescue follows you, cheers you on and warms up at the fire with you.

Play solo with AI crewmates, or invite up to 3 friends to a co-op room with a link. Every case is a new procedurally buried village. Earn coins and XP to unlock more than 40 hand-made crook characters and upgrade perks like warmer gloves, bigger pockets and tougher boots.

Features:
- Dig anywhere: tunnels, ramps, shafts and stairs through a fully diggable snow world
- Survival: keep warm, eat, and hide from blizzards and the freezing night
- Rescue your crew: free trapped crewmates and bring everyone home
- Solve the case: collect clue notes, tune the radio and call the helicopter
- Co-op for 1–4 players with invite links
- 40+ unlockable chibi crook characters, perks and achievements
- Short interactive tutorial; your progress is saved automatically

---

## Controls

Keyboard & mouse:
- WASD: move
- Mouse: look around
- Left click: dig with the shovel / use the selected item
- Right click: pack snow (build walls and stairs)
- E (hold): search, open doors, light fires, rescue and thaw crewmates
- Shift: run
- Space: jump
- 1–4 / mouse wheel: select shovel or pocket item (Q = quick-swap)
- C: compass
- M: village map
- F: flashlight
- H: tell your crew to wait / follow
- G: give an item to a crewmate / drop it
- T: quick chat (co-op)
- Esc: pause

Touch (mobile / tablet):
- Left stick: move
- Drag on the right side: look around
- ⛏ button: dig / use item
- ❄ button: pack snow
- E button: interact (hold to search / rescue)
- Jump and run buttons, tap a slot to select an item
- 🧭 🗺 🔦 buttons: compass, map and flashlight

---

## Suggested category and tags

- Category: Adventure (or Action)
- Tags: survival, snow, digging, co-op, multiplayer, 3d, first person, rescue, escape, funny

---

## Submission settings to select

- Progress Save: **"Yes, using the Data Module from the CrazyGames SDK"**. The game saves coins, XP, unlocked characters, perks, achievements, settings and tutorial progress through `CrazyGames.SDK.data`. If this option is not selected, CrazyGames turns the data module off. The game then falls back to the browser's local storage, so progress won't sync across devices.
- Orientation: Landscape. The game also has touch controls for mobile and tablet.
- Multiplayer: yes, 1–4 players co-op via invite link (CrazyGames invite button and `roomId` invite parameter).
- PEGI: 12 (cartoon peril, comic crook characters, no blood).

## Files in this folder

| File | What it is |
| --- | --- |
| `cold-case-crew-crazygames.zip` | Upload this. It contains a single `index.html` with the whole game inlined (code, styles, font). The only external file is the CrazyGames SDK script that CrazyGames requires. |
| `cold-case-crew-landscape-1920x1080.mp4` | Preview video, landscape 16:9, 1920×1080 |
| `cold-case-crew-portrait-1080x1620.mp4` | Preview video, portrait 2:3, 1080×1620 |
| `STORE-TEXT.md` | This file |

Rebuild the zip after code changes with `npm run pack:crazygames`.
