// HOLLOWFALL — the five staged scenes behind `?shot=`.
//
// Each scene builds its own world in main, then this module fast-forwards the simulation with
// real ticks (never by faking blocks) and positions the player. Input is frozen by main, so the
// captured frame is reproducible from the seed and the scene name alone.

import {
  TILE,
  STEP,
  VIEW_W,
  VIEW_H,
  PLANK,
  LANTERN,
  SAND,
  STONE,
  TURF,
  SOIL,
  SCORE_PER_BEACON,
  SCORE_PER_SECOND,
} from './config.js';
import { tickWorld, placeBlock, placeLantern, breakBlock, isSolid, getBlock } from './world.js';
import { updateGravity } from './gravity.js';

export const SHOT_NAMES = ['start', 'play', 'flip', 'build', 'end'];

/** Advance the world without player input; gravity stays where the scene put it. */
function run(game, seconds) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let i = 0; i < steps; i++) {
    tickWorld(game.world, STEP, game.gravity.dir);
    game.renderer.updateParticles(STEP, game.gravity.dir);
    game.time += STEP;
  }
  game.time = game.world.time;
}

function settleOnTop(game, tileX) {
  const world = game.world;
  const p = game.player;
  const y = world.surfaces[tileX];
  p.x = (tileX + 0.5) * TILE - p.w / 2;
  p.y = y * TILE - p.h;
  p.vx = 0;
  p.vy = 0;
  p.onGround = true;
  p.coyote = 0.08;
  p.facing = 1;
}

function settleUnder(game, tileX) {
  const world = game.world;
  const p = game.player;
  const y = world.bottoms[tileX];
  p.x = (tileX + 0.5) * TILE - p.w / 2;
  p.y = (y + 1) * TILE;
  p.vx = 0;
  p.vy = 0;
  p.onGround = true;
  p.coyote = 0.08;
  p.facing = 1;
}

function plank(world, x, y) {
  if (getBlock(world, x, y) === 0) placeBlock(world, x, y, PLANK, null);
}

function lightSocket(world, socket) {
  if (!socket || socket.lit) return false;
  const result = placeLantern(world, socket.openX, socket.openY, null);
  return !!result.lit;
}

function settleParticles(game, seconds) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let i = 0; i < steps; i++) {
    game.renderer.updateParticles(STEP, game.gravity.dir);
  }
}

/** Nudge a build site off a socket so the scene never digs through a beacon hole. */
function clearOfSockets(world, x, pad = 3) {
  for (let d = 0; d < 10; d++) {
    for (const candidate of [x + d, x - d]) {
      if (world.sockets.some((s) => Math.abs(s.x - candidate) <= pad)) continue;
      if (getBlock(world, candidate, world.surfaces[candidate]) === 0) continue;
      return candidate;
    }
  }
  return x;
}

function score(game) {
  return game.world.beacons * SCORE_PER_BEACON + Math.floor(game.time) * SCORE_PER_SECOND;
}

/**
 * Stage `name` on a freshly created game. Returns the scene name, or null when the query is
 * unknown. main is responsible for freezing input and setting __shotReady.
 */
export function stageShot(game, name) {
  if (!SHOT_NAMES.includes(name)) return null;

  game.renderer.clearParticles();
  game.shot = name;
  game.endAlpha = 0;

  if (name === 'start') {
    game.status = 'title';
    game.player.facing = 1;
    game.player.counts = [1, 2, 0];
    game.player.lanterns = 1;
    run(game, 2.2);
    game.snapCamera(true);
    return name;
  }

  if (name === 'play') {
    game.status = 'play';
    run(game, 20);
    const world = game.world;
    const midX = Math.round((world.island.left + world.island.right) / 2);
    const x = clearOfSockets(world, clampTile(world, midX + 7), 4);
    const surface = world.surfaces[x];

    // A dug-out step: two blocks lifted from the crown, chips still in the air.
    breakBlock(world, x, surface);
    breakBlock(world, x + 1, surface);
    breakBlock(world, x + 1, surface + 1);
    game.renderer.chips(x, surface, TURF, 12);
    game.renderer.chips(x + 1, surface, SOIL, 7);
    settleParticles(game, 0.14);

    // A small plank stair rising to the right.
    plank(world, x + 4, surface - 1);
    plank(world, x + 5, surface - 2);
    plank(world, x + 5, surface - 1);
    plank(world, x + 6, surface - 3);
    plank(world, x + 6, surface - 2);

    // One beacon already burning, close enough to the dig to be in frame and glow.
    const topSocket = world.sockets
      .filter((s) => s.side === 'top' && Math.abs(s.x - x) > 4 && Math.abs(s.x - x) < 18)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    if (topSocket) {
      lightSocket(world, topSocket);
      game.renderer.sparkle(topSocket.openX, topSocket.openY, 16);
    }

    settleOnTop(game, x - 1);
    game.player.y = world.surfaces[x - 1] * TILE - game.player.h;
    game.player.counts = [2, 3, 4];
    game.player.lanterns = 3;
    game.player.selected = 2;
    game.player.walkPhase = 1;
    game.player.swing = 0.12;
    game.player.digCooldown = 0.2;
    game.time = Math.max(game.time, 21.4);
    game.score = score(game);
    game.pointer = null;
    game.hover = { x: x + 1, y: surface, valid: true };
    game.camera.x = (x - 8) * TILE;
    game.snapCamera(true);
    return name;
  }

  if (name === 'flip') {
    game.status = 'play';
    run(game, 26);
    const world = game.world;
    const gravity = game.gravity;
    gravity.dir = -1;
    gravity.inverted = true;
    gravity.breath = 0.58;
    gravity.flips = 1;
    gravity.invertedFor = 3.1;
    gravity.lock = 0;

    const socket =
      world.sockets.find((s) => s.side === 'bottom' && s.x < world.island.right - 12) ??
      world.sockets.find((s) => s.side === 'bottom');
    const x = socket ? socket.x + 7 : Math.round((world.island.left + world.island.right) / 2);
    settleUnder(game, x);

    // Lanterns burning in the socket above and one on the shelf: the underside should glow.
    if (socket) {
      lightSocket(world, socket);
      game.renderer.sparkle(socket.openX, socket.openY, 18);
    }
    const bottom = world.bottoms[x];
    plank(world, x + 2, bottom + 1);
    plank(world, x + 3, bottom + 1);
    plank(world, x + 3, bottom + 2);
    // Two stones knocked loose from the ceiling, their chips flying upward in the flipped gravity.
    breakBlock(world, x + 1, bottom);
    breakBlock(world, x + 4, bottom);
    game.renderer.chips(x + 1, bottom, STONE, 30);
    game.renderer.chips(x + 4, bottom, SOIL, 22);
    game.renderer.chips(x + 1, bottom - 1, STONE, 14);
    game.renderer.puff(x + 2, bottom + 2, '#d9c6b0', 4);
    settleParticles(game, 0.12);

    game.player.counts = [1, 2, 3];
    game.player.lanterns = 2;
    game.player.selected = 2;
    game.player.walkPhase = 0;
    game.player.swing = 0.14;
    game.player.digCooldown = 0.2;
    game.time = Math.max(game.time, 27.6);
    game.score = score(game);
    game.hover = { x: x + 2, y: bottom + 1, valid: true };
    game.snapCamera(true);
    return name;
  }

  if (name === 'build') {
    game.status = 'play';
    run(game, 12);
    const world = game.world;
    const midX = Math.round((world.island.left + world.island.right) / 2);
    const x = clampTile(world, midX - 10);
    const s = world.surfaces[x];
    for (let i = 0; i < 7; i++) {
      plank(world, x + i, s - 1);
      if (i > 2) plank(world, x + i, s - 2);
    }
    const topSocket = world.sockets.find((sock) => sock.side === 'top' && Math.abs(sock.x - x) < 12);
    if (topSocket) lightSocket(world, topSocket);
    settleOnTop(game, x + 3);
    game.player.y = (s - 3) * TILE - game.player.h;
    game.player.counts = [1, 4, 2];
    game.player.lanterns = 2;
    game.player.selected = 2;
    game.time = Math.max(game.time, 13.2);
    game.score = score(game);
    game.snapCamera(true);
    return name;
  }

  // --- end: the hollow has eaten the heart, the lamplighter is gone.
  game.status = 'fail';
  run(game, 40);
  const world = game.world;
  world.beacons = 2;
  // Collapse both fronts onto the last few columns the hollow has not reached yet.
  const keep = 6;
  world.hollow.left = world.lastRightCol - keep;
  world.hollow.right = world.lastRightCol + 1.5;
  world.lastLeftCol = world.lastRightCol - keep - 7;
  world.time = 44.6;
  run(game, 1.6);
  game.time = 47.4;
  game.gravity.inverted = false;
  game.gravity.dir = 1;
  game.gravity.breath = 0.34;
  game.player.y = world.h * TILE + 40;
  game.player.vy = 120;
  game.player.onGround = false;
  game.failReason = 'THE HOLLOW TOOK THE LAST STONE';
  game.score = score(game);
  game.endAlpha = 1;
  game.vignette = 0.5;
  game.flashColor = '#ff7a66';
  game.hover = null;
  game.snapCamera(true);
  game.camera.x = Math.max(
    0,
    Math.min(world.island.right * TILE - VIEW_W * 0.62, world.w * TILE - VIEW_W),
  );
  game.camera.y = Math.max(0, world.island.top * TILE - VIEW_H * 0.4);
  return name;
}

function clampTile(world, x) {
  return Math.max(world.lastLeftCol + 4, Math.min(world.lastRightCol - 8, x));
}
