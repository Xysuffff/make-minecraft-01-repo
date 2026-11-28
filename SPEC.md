# HOLLOWFALL — build spec

A complete, polished, original browser game: a side-view voxel sky-island sandbox whose one bent
rule is **gravity flips**. Nothing from Minecraft: own name, own blocks, own art, own sounds.

Everything below goes in this repository. The game lives in `game/` as plain static ES modules,
loaded by `game/index.html` with `<script type="module" src="src/main.js">`. No network, no
libraries, no build step, no fonts or images from outside `game/`.

## The fantasy

A pastel dusk sky. A rock island floats in it, grass on top, ore in its belly, stalactites below.
A creeping "hollow" — empty dark — eats the island from both far edges inward. You are a small
lamplighter with a lantern pack. You cannot save the whole island; you can light its beacons.

## The twist (the whole game bends around it)

**Gravity is a switch.** Press SPACE and the island's gravity inverts for 6 seconds: sand and
loose blocks fall up, water flows up, dropped items fly up, the player falls up, the camera
turns over. The flip has a **breath meter** that only drains while inverted; when it empties,
gravity snaps back and everything falls down again. Under the island are ore veins and three
beacon sockets reachable only while flipped, or by building stalactite platforms downward from
the rim. Building a floor above you while you fall up is a normal, necessary move.

So the twist changes what a good build is: on the top you build upward stairs and roofs, under
the island you build hanging shelves and ceilings you walk on upside-down.

## Blocks and rules (a handful, no more)

Six block kinds only: `turf`, `soil`, `stone`, `sand`, `water`, plus crafted `lantern` and
`plank`. (Seven with plank; keep it at that.)

- Sand is loose: on the next gravity tick it falls with gravity until supported.
- Water is loose the same way, and spreads sideways one cell per tick.
- The player digs with left click (breaks the block under the cursor, gives an item), and places
  the selected item with right click. Placing a solid block inside yourself is refused.
- Player has a 3-slot hotbar: sand, stone, plank; lanterns are placed from a separate counter.
- Fall damage is not needed, but falling off the island into open sky loses.

## Goal, fail, restart

- Six **beacon sockets** sit in the rock: three on the island top, three on its underside. A
  lantern placed on a socket lights it. Lit beacons push the hollow back and add score.
- The **hollow** advances from the left and right ends of the island at a slow steady rate and
  erodes blocks it touches; it speeds up as time passes.
- **Fail**: the player falls out of the world (below or above the visible sky band), or the
  hollow reaches the island's last column, or breath empties while the player is airborne with
  nothing under them. A "snuffed" screen names the score and offers restart with R.
- **Win**: all six beacons lit, the sky turns to dawn, "DAWN" screen with time and score.
- **Restart**: R on any end screen returns to a fresh world from a new seed.

## HUD

Top-left: beacons lit of six (six small lamp icons that fill). Top-center: a thin breath bar and
the gravity arrow (▼ down / ▲ up) that flips with the gravity state. Top-right: hollow threat
meter and elapsed time. Bottom-center: the 3-slot hotbar with counts, the lantern count, and key
hints. Pixel type drawn on the canvas, readable when the screenshot is shrunk to a third.

## Look and feel

- One logical canvas 480×270, scaled integer-nearest to the window, `image-rendering: pixelated`.
  1280×720 viewport must show it crisp and full-bleed.
- Own palette: dusk violets, warm coral lantern light, teal hollow. Per-block procedural texture
  (seeded per-cell noise dithering) so no tile repeats visibly; a dithered textured sky gradient,
  parallax cloud bands, two far silhouette islands, drifting motes.
- Every action gives feedback: block break burst of chips, place thunk, coin-like chime when a
  beacon lights, a whoosh and screen-edge vignette on flip, screen shake on the hollow eating rock,
  the player sprite turning over on flip with a fluttering coat.
- Player is a small drawn character (8×12 px) with a lantern, idle bob, walk frames, and a
  distinctly different pose when inverted.

## Sound

Small WebAudio synth, all generated in code and started after the first click: dig thud, place
click, lantern chime (two-note), flip whoosh (noise sweep), hollow rumble, fail buzz, dawn chord.
A mute key (M) and a mute icon in the HUD.

## Determinism and screenshot staging

- World generation is seeded from `?seed=<int>` (default 1) with a small xorshift PRNG; never
  `Math.random` in game logic.
- Fixed 60 Hz simulation step with an accumulator; rendering interpolates nothing that changes
  world state.
- `?shot=start|play|flip|build|end` stages a scene, fast-forwards the sim a set number of ticks,
  freezes input, and sets `window.__shotReady = true` two rendered frames after the scene is
  fully staged. The four scenes: `start` the title screen, `play` normal gravity mid-dig with
  blocks broken and a small built stair, `flip` gravity inverted with the player upside-down
  under the island placing a block and debris flying up, `end` the fail screen with the hollow
  eating the last columns.

## Files (one clear job each; the judge reads the names)

```
game/index.html          canvas, module script, page shell
game/src/main.js         boot, canvas scaling, fixed-step loop
game/src/config.js       constants, palette, block table, seeds
game/src/random.js       xorshift PRNG and hashes
game/src/world.js        island generation, block set/get, sand and water ticking, hollow erosion
game/src/gravity.js      gravity state machine and breath meter
game/src/player.js       movement, jump, dig, place, inventory
game/src/render.js       sky, parallax, blocks, sprites, particles
game/src/hud.js          beacons, breath, threat, hotbar, hints, title and end screens
game/src/audio.js        WebAudio synth
game/src/input.js        keys and mouse to intents
game/src/shots.js        screenshot scenes
```

Root: `main.ts` (hand-in), `vendor/makefun-game.ts` (copy from the kit unchanged), `serve.ts`,
`shots.json`, `.makefun/owner.json`, `README.md`, `LICENSE`.

## Hand-in program

`main.ts`, Node 22, standard library only: `mkdirSync(out, {recursive:true})`, copy `game/` and
`screenshots/` to `$MAKEFUN_OUTPUT_DIR` (default `/output`), then write `out/dossier.json` with
`buildDossier(out, {text_max_bytes:163840, screenshots:{max:4,max_bytes:262144},
game_max_files:993, game_max_bytes:50331648, game_path_max_bytes:1000})` imported from
`./vendor/makefun-game.ts`. Do not remove `/output` first. Keep it deterministic.

## Screenshots

4 PNGs at 1280×720, each under 256 KiB, real browser renders of these scenes (never edited):
`1-start.png` (title), `2-play.png` (digging and building on top), `3-flip.png` (inverted, under
the island, debris falling up), `4-end.png` (fail screen). `shots.json` lists each file with its
query.

## Build in rounds

Write, run `node serve.ts`, play it with a headless Chrome pass, then revise the files that feel
wrong. Revise at least a few files more than once. Keep the simulation honest: everything shown
in a screenshot must exist in the code.
