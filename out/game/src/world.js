// HOLLOWFALL — the floating island, its blocks, and the hollow that eats it.
//
// The world is a flat Uint8Array of block ids, WORLD_W x WORLD_H tiles. Everything here is
// pure simulation: no drawing, no input, no audio. `createWorld(seed)` grows the island,
// `tickWorld(world, dt, gravityDir)` advances loose blocks and the hollow, and the helpers
// below are the only way the rest of the game touches a cell.

import {
  AIR,
  TURF,
  SOIL,
  STONE,
  SAND,
  WATER,
  LANTERN,
  PLANK,
  BLOCKS,
  TILE,
  WORLD_W,
  WORLD_H,
  ISLAND_MARGIN,
  ISLAND_BASE_Y,
  HOLLOW,
  LOOSE_TICK,
  WATER_SPREAD,
  SOCKETS_TOP,
  SOCKETS_BOTTOM,
  BEACON_TOTAL,
} from './config.js';
import { makeRng, hashUnit, noise1, clamp } from './random.js';

const cell = (world, x, y) => y * world.w + x;

// ---------------------------------------------------------------- creation

/**
 * Build a fresh island. The returned world owns its blocks, six beacon sockets, the hollow
 * fronts and the spawn point. `seed` is the only source of variation.
 */
export function createWorld(seed = 1) {
  const world = {
    seed,
    w: WORLD_W,
    h: WORLD_H,
    tiles: new Uint8Array(WORLD_W * WORLD_H),
    scratch: new Uint8Array(WORLD_W * WORLD_H),
    surfaces: new Int16Array(WORLD_W).fill(-1),
    bottoms: new Int16Array(WORLD_W).fill(-1),
    island: { left: 0, right: 0, top: 0, bottom: 0 },
    sockets: [],
    beacons: 0,
    lanterns: 0,
    spawn: { x: 0, y: 0 },
    hollow: {
      left: 0,
      right: 0,
      startLeft: 0,
      startRight: 0,
      eaten: 0,
      progress: 0,
      reachedEnd: false,
    },
    lastLeftCol: 0,
    lastRightCol: 0,
    time: 0,
    tick: 0,
    looseStep: 0,
    looseClock: 0,
  };
  generate(world);
  return world;
}

// ---------------------------------------------------------------- generation

function generate(world) {
  const { w, h, tiles, surfaces, bottoms } = world;
  const seed = world.seed;
  const rng = makeRng(seed * 2654435761 + 7);

  const left = ISLAND_MARGIN;
  const right = w - ISLAND_MARGIN - 1;
  const baseY = ISLAND_BASE_Y;

  // The skyline: two soft noise octaves, dipping away at the rims so the rock reads as floating.
  for (let x = left; x <= right; x++) {
    const roll = (noise1(x * 0.08, seed + 11) - 0.5) * 6.5 + (noise1(x * 0.23, seed + 37) - 0.5) * 1.8;
    const edge = Math.min(x - left, right - x);
    const dip = edge < 7 ? Math.round((7 - edge) * 1.1) : 0;
    surfaces[x] = clamp(Math.round(baseY + roll) + dip, 12, h - 42);
  }

  // The belly: turf crust, soil, stone, deepest in the middle.
  for (let x = left; x <= right; x++) {
    const top = surfaces[x];
    const edge = Math.min(x - left, right - x);
    const belly = 6 + Math.round(noise1(x * 0.15, seed + 53) * 4) + Math.round(Math.min(edge, 10) * 0.35);
    const bottom = clamp(Math.max(top + 6, top + belly), top + 6, h - 16);
    bottoms[x] = bottom;
    for (let y = top; y <= bottom; y++) {
      const i = cell(world, x, y);
      if (y === top) tiles[i] = TURF;
      else if (y <= top + 3) tiles[i] = SOIL;
      else tiles[i] = STONE;
    }
  }

  // Sand lenses near the surface, three tiles deep and wide enough to dig.
  let sx = left + 5;
  while (sx < right - 6) {
    const run = rng.irange(3, 7);
    if (rng.chance(0.4)) {
      for (let k = 0; k < run && sx + k <= right; k++) {
        const x = sx + k;
        for (let d = 0; d < 3; d++) {
          const y = surfaces[x] + d;
          if (y <= bottoms[x] - 2) tiles[cell(world, x, y)] = SAND;
        }
      }
    }
    sx += run + rng.irange(4, 12);
  }

  // Sealed underground water pockets: places the flip can turn into a ceiling leak.
  for (let p = 0; p < 3; p++) {
    for (let tries = 0; tries < 14; tries++) {
      const px = rng.irange(left + 10, right - 12);
      const top = surfaces[px];
      const bottom = bottoms[px];
      if (bottom - top < 13) continue;
      const width = rng.irange(3, 5);
      const height = 2;
      const py = rng.irange(top + 6, bottom - 4);
      let clear = true;
      for (let dx = 0; dx < width; dx++) {
        for (let dy = 0; dy < height; dy++) {
          if (tiles[cell(world, px + dx, py + dy)] !== STONE) clear = false;
        }
      }
      if (!clear) continue;
      for (let dx = 0; dx < width; dx++) {
        tiles[cell(world, px + dx, py + height - 1)] = WATER;
        if (height > 1) tiles[cell(world, px + dx, py)] = AIR;
      }
      break;
    }
  }

  // Six sockets: three in the turf on top, three in the stone underside.
  const span = right - left;
  world.sockets = [];
  for (let n = 0; n < SOCKETS_TOP; n++) {
    const frac = (n + 1) / (SOCKETS_TOP + 1);
    const x = clamp(Math.round(left + span * frac + rng.irange(-2, 2)), left + 3, right - 3);
    const y = surfaces[x];
    tiles[cell(world, x, y)] = TURF;
    tiles[cell(world, x, y - 1)] = AIR;
    world.sockets.push({ x, y, side: 'top', openX: x, openY: y - 1, lit: false, index: world.sockets.length });
  }
  for (let n = 0; n < SOCKETS_BOTTOM; n++) {
    const frac = (n + 1) / (SOCKETS_BOTTOM + 1);
    const x = clamp(Math.round(left + span * frac + rng.irange(-2, 2)), left + 3, right - 3);
    const y = bottoms[x];
    tiles[cell(world, x, y)] = STONE;
    tiles[cell(world, x, y + 1)] = AIR;
    tiles[cell(world, x, y + 2)] = AIR;
    world.sockets.push({ x, y, side: 'bottom', openX: x, openY: y + 1, lit: false, index: world.sockets.length });
  }

  // Stalactites hang from the underside, never over a socket.
  let lowest = 0;
  for (let x = left + 2; x <= right - 2; x++) {
    if (isSocketColumn(world, x)) continue;
    if (!rng.chance(0.42)) continue;
    const bottom = bottoms[x];
    const length = rng.irange(1, 3);
    for (let d = 1; d <= length; d++) {
      const y = bottom + d;
      if (y >= h - 2) break;
      if (tiles[cell(world, x, y)] !== AIR) break;
      tiles[cell(world, x, y)] = STONE;
      lowest = Math.max(lowest, y);
    }
  }

  let highest = h;
  for (let x = left; x <= right; x++) highest = Math.min(highest, surfaces[x]);
  world.island = { left, right, top: highest, bottom: lowest };

  // Spawn on the crown, on the first solid column near the middle.
  const mid = Math.round((left + right) / 2);
  let spawnX = mid;
  for (let d = 0; d < 12; d++) {
    if (surfaces[mid + d] > 0) {
      spawnX = mid + d;
      break;
    }
  }
  world.spawn = { x: (spawnX + 0.5) * TILE, y: surfaces[spawnX] * TILE };

  const startLeft = left - HOLLOW.startGap;
  const startRight = right + HOLLOW.startGap;
  world.hollow.left = startLeft;
  world.hollow.right = startRight;
  world.hollow.startLeft = startLeft;
  world.hollow.startRight = startRight;
  world.lastLeftCol = Math.floor(startLeft);
  world.lastRightCol = Math.ceil(startRight);
}

function isSocketColumn(world, x) {
  for (const socket of world.sockets) {
    if (Math.abs(socket.x - x) <= 1) return true;
  }
  return false;
}

// ---------------------------------------------------------------- block access

export function inBounds(world, x, y) {
  return x >= 0 && y >= 0 && x < world.w && y < world.h;
}

/** A cell's block id; open sky off the edge of the array reads as AIR. */
export function getBlock(world, x, y) {
  if (!inBounds(world, x, y)) return AIR;
  return world.tiles[y * world.w + x];
}

export function setBlock(world, x, y, id) {
  if (!inBounds(world, x, y)) return false;
  const before = world.tiles[y * world.w + x];
  if (before === id) return false;
  if (before === LANTERN) world.lanterns = Math.max(0, world.lanterns - 1);
  if (id === LANTERN) world.lanterns++;
  world.tiles[y * world.w + x] = id;
  return true;
}

export function isSolid(world, x, y) {
  return BLOCKS[getBlock(world, x, y)].solid;
}

export function isLoose(world, x, y) {
  return BLOCKS[getBlock(world, x, y)].loose;
}

export function isAir(world, x, y) {
  return getBlock(world, x, y) === AIR;
}

/** Dig: remove one block and report what was there (AIR when there was nothing to dig). */
export function breakBlock(world, x, y) {
  const id = getBlock(world, x, y);
  if (id === AIR || id === WATER) return AIR;
  setBlock(world, x, y, AIR);
  return id;
}

/** Place a crafted block. Solid blocks may not be placed inside the player's box. */
export function placeBlock(world, x, y, id, playerBox = null) {
  if (!inBounds(world, x, y)) return false;
  if (getBlock(world, x, y) !== AIR) return false;
  if (playerBox !== null && BLOCKS[id].solid && boxOverlapsTile(playerBox, x, y)) return false;
  setBlock(world, x, y, id);
  return true;
}

export function tileBox(x, y) {
  return { x: x * TILE, y: y * TILE, w: TILE, h: TILE };
}

export function boxOverlapsTile(box, tx, ty) {
  const left = tx * TILE;
  const top = ty * TILE;
  return box.x < left + TILE && box.x + box.w > left && box.y < top + TILE && box.y + box.h > top;
}

// ---------------------------------------------------------------- beacons

/** The socket whose open cell is (x, y), or null. */
export function socketAt(world, x, y) {
  for (const socket of world.sockets) {
    if (socket.openX === x && socket.openY === y) return socket;
  }
  return null;
}

export function litBeacons(world) {
  return world.beacons;
}

/**
 * Put a lantern in an empty cell. If that cell is a socket's mouth the socket lights: the
 * beacon counter goes up, both hollow fronts retreat a little, and the caller plays the chime.
 */
export function placeLantern(world, x, y, playerBox = null) {
  if (!inBounds(world, x, y)) return { ok: false, lit: false, socket: null };
  if (getBlock(world, x, y) !== AIR) return { ok: false, lit: false, socket: null };
  if (playerBox !== null && boxOverlapsTile(playerBox, x, y)) return { ok: false, lit: false, socket: null };
  const socket = socketAt(world, x, y);
  setBlock(world, x, y, LANTERN);
  if (socket !== null && !socket.lit) {
    socket.lit = true;
    world.beacons = Math.min(BEACON_TOTAL, world.beacons + 1);
    pushBackHollow(world);
    return { ok: true, lit: true, socket };
  }
  return { ok: true, lit: false, socket };
}

/** The hollow recoils from both rims; columns already eaten stay empty. */
export function pushBackHollow(world, amount = HOLLOW.pushBack) {
  const hollow = world.hollow;
  const floorLeft = world.island.left - HOLLOW.startGap;
  const ceilingRight = world.island.right + HOLLOW.startGap;
  hollow.left = Math.max(floorLeft, hollow.left - amount);
  hollow.right = Math.min(ceilingRight, hollow.right + amount);
  world.lastLeftCol = Math.min(world.lastLeftCol, Math.floor(hollow.left));
  world.lastRightCol = Math.max(world.lastRightCol, Math.ceil(hollow.right));
}

export function allBeaconsLit(world) {
  return world.beacons >= BEACON_TOTAL;
}

// ---------------------------------------------------------------- simulation

/**
 * Advance loose blocks and the hollow. `gravityDir` is +1 down or -1 up, and sand, water and
 * the hollow all obey it. Returns a small list of events the presentation layer may react to:
 * {type:'sand'|'water'|'hollow', x, y, side?}.
 */
export function tickWorld(world, dt, gravityDir = 1) {
  const step = clamp(dt, 0, 0.1);
  const events = [];
  world.time += step;
  world.tick++;
  world.looseClock += step;
  let guard = 0;
  while (world.looseClock >= LOOSE_TICK && guard < 6) {
    world.looseClock -= LOOSE_TICK;
    stepLoose(world, gravityDir, events);
    world.looseStep++;
    guard++;
  }
  stepHollow(world, step, events);
  return events;
}

function stepLoose(world, dir, events) {
  const { w, h, tiles, scratch } = world;
  scratch.fill(0);
  const descending = dir > 0;
  const start = descending ? h - 1 : 0;
  const end = descending ? -1 : h;
  const stride = descending ? -1 : 1;
  const canSpread = world.looseStep % WATER_SPREAD === 0;

  for (let y = start; y !== end; y += stride) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (scratch[i] === 1) continue;
      const id = tiles[i];
      if (id !== SAND && id !== WATER) continue;

      const ny = y + dir;
      if (ny < 0 || ny >= h) {
        tiles[i] = AIR;
        continue;
      }
      const j = ny * w + x;
      const below = tiles[j];

      if (id === SAND) {
        if (!BLOCKS[below].solid && below !== SAND) {
          swap(world, i, j);
          if (hashUnit(x, ny, world.tick) < 0.07) events.push({ type: 'sand', x, y: ny });
        }
        continue;
      }

      // Water: fall first, then creep sideways over whatever holds it up.
      if (below === AIR) {
        swap(world, i, j);
        continue;
      }
      if (below !== WATER && BLOCKS[below].solid && canSpread) {
        const first = (world.looseStep + x + y) % 2 === 0 ? 1 : -1;
        for (const side of [first, -first]) {
          const nx = x + side;
          if (nx < 0 || nx >= w) continue;
          const k = y * w + nx;
          if (tiles[k] !== AIR || scratch[k] === 1) continue;
          const sy = y + dir;
          if (sy < 0 || sy >= h) continue;
          const support = tiles[sy * w + nx];
          if (!BLOCKS[support].solid && support !== WATER) continue;
          swap(world, i, k);
          if (hashUnit(x, y, world.tick) < 0.05) events.push({ type: 'water', x: nx, y });
          break;
        }
      }
    }
  }
}

function swap(world, i, j) {
  const tiles = world.tiles;
  const tmp = tiles[i];
  tiles[i] = tiles[j];
  tiles[j] = tmp;
  world.scratch[i] = 1;
  world.scratch[j] = 1;
}

function stepHollow(world, dt, events) {
  const hollow = world.hollow;
  if (hollow.reachedEnd) return;

  const speed = Math.min(HOLLOW.maxSpeed, HOLLOW.baseSpeed + world.time * HOLLOW.accel);
  hollow.left += speed * dt;
  hollow.right -= speed * dt;

  const targetLeft = Math.min(Math.floor(hollow.left), world.hollow.startRight);
  while (world.lastLeftCol < targetLeft && world.lastLeftCol < world.lastRightCol) {
    world.lastLeftCol++;
    if (erodeColumn(world, world.lastLeftCol, events)) {
      events.push({ type: 'hollow', x: world.lastLeftCol, side: 'left' });
    }
  }

  const targetRight = Math.max(Math.ceil(hollow.right), world.hollow.startLeft);
  while (world.lastRightCol > targetRight && world.lastRightCol > world.lastLeftCol) {
    world.lastRightCol--;
    if (erodeColumn(world, world.lastRightCol, events)) {
      events.push({ type: 'hollow', x: world.lastRightCol, side: 'right' });
    }
  }

  const span = hollow.startRight - hollow.startLeft;
  const consumed = hollow.left - hollow.startLeft + (hollow.startRight - hollow.right);
  hollow.progress = clamp(consumed / span, 0, 1);

  if (world.lastLeftCol >= world.lastRightCol) {
    hollow.reachedEnd = true;
    hollow.progress = 1;
  }
}

/** Dark eats a whole column; returns whether anything solid was actually removed. */
function erodeColumn(world, x, events) {
  if (x < 0 || x >= world.w) return false;
  let removed = 0;
  for (let y = 0; y < world.h; y++) {
    const i = y * world.w + x;
    const id = world.tiles[i];
    if (id === AIR) continue;
    if (id === LANTERN) world.lanterns = Math.max(0, world.lanterns - 1);
    world.tiles[i] = AIR;
    if (id !== WATER) removed++;
  }
  if (removed > 0) {
    world.hollow.eaten += removed;
    if (events) events.push({ type: 'erode', x, removed });
  }
  return removed > 0;
}

// ---------------------------------------------------------------- queries

/** The hollow's inward reach on each side, in whole columns (for the HUD threat meter). */
export function hollowReach(world) {
  return {
    left: world.lastLeftCol - world.island.left + 1,
    right: world.island.right - world.lastRightCol + 1,
    progress: world.hollow.progress,
  };
}

/** Ground height in pixels at a world x, for spawn helpers and particles. */
export function surfaceAt(world, tileX) {
  const x = clamp(Math.floor(tileX), 0, world.w - 1);
  const y = world.surfaces[x];
  return y > 0 ? y * TILE : world.spawn.y;
}

export { PLANK, SAND, STONE, TURF, SOIL, WATER, LANTERN, AIR };
