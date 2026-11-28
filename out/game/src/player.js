// HOLLOWFALL — the lamplighter: movement, jumping, digging, placing and pockets.
//
// Collision is axis-separated against the tile grid and works the same upside down: gravity
// only says which way "down" is, and everything else follows. The player never reads keys —
// main.js hands it a small intent object and this module does the rest.

import {
  PLAYER,
  TILE,
  BLOCKS,
  HOTBAR,
  START_COUNTS,
  START_LANTERNS,
  PICKUP_PER_BREAK,
  LANTERN_MAX,
  LANTERN,
  SAND,
  STONE,
  TURF,
  SOIL,
  PLANK,
  WATER,
  AIR,
} from './config.js';
import {
  getBlock,
  breakBlock,
  placeBlock,
  placeLantern,
  boxOverlapsTile,
  isSolid,
  socketAt,
} from './world.js';

export function createPlayer(world) {
  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    w: PLAYER.w,
    h: PLAYER.h,
    onGround: false,
    coyote: 0,
    jumpBuffer: 0,
    facing: 1,
    walkPhase: 0,
    swing: 0,
    selected: 0,
    counts: START_COUNTS.slice(),
    lanterns: START_LANTERNS,
    digCooldown: 0,
    placeCooldown: 0,
    spawnGrace: 0.6,
  };
  resetPlayer(player, world);
  return player;
}

/** Put the player back on the crown, upright, pockets as they were on a fresh run. */
export function resetPlayer(player, world) {
  player.x = world.spawn.x - player.w / 2;
  player.y = world.spawn.y - player.h;
  player.vx = 0;
  player.vy = 0;
  player.onGround = true;
  player.coyote = 0;
  player.jumpBuffer = 0;
  player.facing = 1;
  player.walkPhase = 0;
  player.swing = 0;
  player.selected = 0;
  player.counts = START_COUNTS.slice();
  player.lanterns = START_LANTERNS;
  player.digCooldown = 0;
  player.placeCooldown = 0;
  player.spawnGrace = 0.6;
}

export function playerBox(player) {
  return { x: player.x, y: player.y, w: player.w, h: player.h };
}

export function playerCenter(player) {
  return { x: player.x + player.w / 2, y: player.y + player.h / 2 };
}

// ---------------------------------------------------------------- collision

function collides(world, x, y, w, h) {
  const x0 = Math.floor(x / TILE);
  const x1 = Math.floor((x + w - 0.001) / TILE);
  const y0 = Math.floor(y / TILE);
  const y1 = Math.floor((y + h - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (isSolid(world, tx, ty)) return true;
    }
  }
  return false;
}

function moveX(player, world, amount) {
  if (amount === 0) return false;
  player.x += amount;
  if (!collides(world, player.x, player.y, player.w, player.h)) return false;
  if (amount > 0) {
    const col = Math.floor((player.x + player.w - 0.001) / TILE);
    player.x = col * TILE - player.w;
  } else {
    const col = Math.floor(player.x / TILE);
    player.x = (col + 1) * TILE;
  }
  player.vx = 0;
  return true;
}

function moveY(player, world, amount) {
  if (amount === 0) return false;
  player.y += amount;
  if (!collides(world, player.x, player.y, player.w, player.h)) return false;
  if (amount > 0) {
    const row = Math.floor((player.y + player.h - 0.001) / TILE);
    player.y = row * TILE - player.h;
  } else {
    const row = Math.floor(player.y / TILE);
    player.y = (row + 1) * TILE;
  }
  player.vy = 0;
  return true;
}

/** True when a one-pixel strip in the gravity direction touches solid rock. */
function touchingGround(world, player, dir) {
  return collides(world, player.x, player.y + dir, player.w, player.h);
}

function approach(value, target, maxDelta) {
  if (value < target) return Math.min(target, value + maxDelta);
  if (value > target) return Math.max(target, value - maxDelta);
  return target;
}

// ---------------------------------------------------------------- physics

/**
 * Advance the player one fixed step.
 * `intent` = { left, right, jump, jumpHeld } — jump is a fresh press; jumpHeld is only used to
 * cut a jump short. Gravity is the state object from gravity.js.
 */
export function updatePlayer(player, intent, world, gravity, dt) {
  const dir = gravity.dir;
  const left = !!intent.left;
  const right = !!intent.right;

  if (player.digCooldown > 0) player.digCooldown = Math.max(0, player.digCooldown - dt);
  if (player.placeCooldown > 0) player.placeCooldown = Math.max(0, player.placeCooldown - dt);
  if (player.spawnGrace > 0) player.spawnGrace = Math.max(0, player.spawnGrace - dt);
  if (player.swing > 0) player.swing = Math.max(0, player.swing - dt);

  // Horizontal drive: accelerate toward the wanted speed, coast to a stop without input.
  const want = (right ? 1 : 0) - (left ? 1 : 0);
  if (want !== 0) {
    player.vx = approach(player.vx, want * PLAYER.speed, PLAYER.accel * dt);
    player.facing = want;
  } else {
    const rate = (player.onGround ? PLAYER.friction : PLAYER.friction * 0.4) * dt;
    player.vx = approach(player.vx, 0, rate);
  }

  // Jump buffer and coyote time make the controls forgiving at 60 Hz.
  if (intent.jump) player.jumpBuffer = PLAYER.jumpBuffer;
  if (player.jumpBuffer > 0) player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);

  if (player.onGround) player.coyote = PLAYER.coyote;
  else if (player.coyote > 0) player.coyote = Math.max(0, player.coyote - dt);

  if (player.jumpBuffer > 0 && player.coyote > 0) {
    player.vy = -PLAYER.jump * dir;
    player.jumpBuffer = 0;
    player.coyote = 0;
    player.onGround = false;
    player.walkPhase += 0.5;
  }

  // Gravity always pulls along dir; short-hop when the key is released early.
  player.vy += PLAYER.gravity * dir * dt;
  if (!intent.jumpHeld && player.vy * dir > PLAYER.jump * 0.45) {
    player.vy = PLAYER.jump * 0.45 * dir;
  }
  const maxFall = PLAYER.maxFall;
  if (player.vy > maxFall) player.vy = maxFall;
  if (player.vy < -maxFall) player.vy = -maxFall;

  moveX(player, world, player.vx * dt);
  moveY(player, world, player.vy * dt);

  player.onGround = touchingGround(world, player, dir);

  if (player.onGround) {
    player.coyote = PLAYER.coyote;
    if (Math.abs(player.vx) > 2) player.walkPhase += Math.abs(player.vx) * dt * 0.28;
  }

  return player;
}

// ---------------------------------------------------------------- digging

function inReach(player, tx, ty, reach) {
  const c = playerCenter(player);
  const dx = (tx + 0.5) * TILE - c.x;
  const dy = (ty + 0.5) * TILE - c.y;
  return dx * dx + dy * dy <= reach * reach * TILE * TILE;
}

/**
 * Break the block at a tile. Only solid world blocks can be dug; water slides away from the
 * cursor. Returns {ok, id, carried} so main can play the right sound and spawn chips.
 */
export function digAt(player, world, tx, ty) {
  if (player.digCooldown > 0) return { ok: false, reason: 'cooldown' };
  if (!inReach(player, tx, ty, PLAYER.digReach)) return { ok: false, reason: 'reach' };
  const id = getBlock(world, tx, ty);
  if (id === AIR || id === WATER) return { ok: false, reason: 'empty' };
  const socket = socketAt(world, tx, ty);
  if (socket && !socket.lit) return { ok: false, reason: 'socket' };

  breakBlock(world, tx, ty);
  player.swing = 0.22;
  player.digCooldown = 0.16;
  const carried = carry(player, id);
  return { ok: true, id, carried, x: tx, y: ty };
}

/** What a broken block gives back. Turf and soil crumble into usable stone rubble. */
function carry(player, id) {
  const amount = PICKUP_PER_BREAK;
  if (id === SAND) {
    player.counts[0] = Math.min(99, player.counts[0] + amount);
    return 'SAND';
  }
  if (id === STONE || id === TURF || id === SOIL) {
    player.counts[1] = Math.min(99, player.counts[1] + amount);
    return 'STONE';
  }
  if (id === PLANK) {
    player.counts[2] = Math.min(99, player.counts[2] + amount);
    return 'PLANK';
  }
  if (id === LANTERN) {
    player.lanterns = Math.min(LANTERN_MAX, player.lanterns + amount);
    return 'LANTERN';
  }
  return null;
}

// ---------------------------------------------------------------- placing

export function selectedBlock(player) {
  if (player.selected >= HOTBAR.length) return LANTERN;
  return HOTBAR[player.selected];
}

export function selectedCount(player) {
  if (player.selected >= HOTBAR.length) return player.lanterns;
  return player.counts[player.selected];
}

/**
 * Place the selected item at a tile. Solid blocks refuse to appear inside the player, and a
 * lantern in a socket mouth lights that beacon. Returns what happened for audio and HUD.
 */
export function placeAt(player, world, tx, ty) {
  if (player.placeCooldown > 0) return { ok: false, reason: 'cooldown' };
  if (!inReach(player, tx, ty, PLAYER.placeReach)) return { ok: false, reason: 'reach' };
  if (getBlock(world, tx, ty) !== AIR) return { ok: false, reason: 'occupied' };
  const box = playerBox(player);
  if (boxOverlapsTile(box, tx, ty)) return { ok: false, reason: 'self' };

  const id = selectedBlock(player);
  if (id === LANTERN) {
    if (player.lanterns <= 0) return { ok: false, reason: 'empty' };
    const result = placeLantern(world, tx, ty, box);
    if (!result.ok) return { ok: false, reason: 'occupied' };
    player.lanterns -= 1;
    player.placeCooldown = 0.16;
    player.swing = 0.18;
    return { ok: true, id: LANTERN, lit: result.lit, socket: result.socket };
  }

  if (player.counts[player.selected] <= 0) return { ok: false, reason: 'empty' };
  if (!placeBlock(world, tx, ty, id, box)) return { ok: false, reason: 'occupied' };
  player.counts[player.selected] -= 1;
  player.placeCooldown = 0.16;
  player.swing = 0.18;
  return { ok: true, id, lit: false };
}

export function selectSlot(player, index) {
  if (index < 0 || index > HOTBAR.length) return false;
  player.selected = index;
  return true;
}

/** How much light the player is carrying: a beacon lantern beats a few loose ones. */
export function carriedLanterns(player) {
  return player.lanterns;
}
