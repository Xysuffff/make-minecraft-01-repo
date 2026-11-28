// HOLLOWFALL — everything you see, and the little particle system behind it.
//
// The renderer owns no simulation state. It is handed the world, the player, gravity and the
// camera once per frame and paints them: a dithered dusk gradient, parallax clouds and far
// islands, per-cell textured blocks, the hollow's dark front, lantern light, the player and
// screen effects. Block sprites are built once from seeded noise so no two cells repeat.

import {
  BLOCKS,
  TILE,
  VIEW_W,
  VIEW_H,
  PALETTE,
  PLAYER,
  WATER,
  LANTERN,
  TURF,
  PLANK,
  STONE,
  SAND,
} from './config.js';
import { getBlock } from './world.js';
import { hashUnit, hash2, noise1, noise2, clamp, makeRng } from './random.js';

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

// ---------------------------------------------------------------- small helpers

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ---------------------------------------------------------------- the sky

/**
 * Bake the gradient once. Each row picks its band from the palette and dithers into the next
 * band with a 4x4 Bayer matrix, so the transitions read as deliberate pixel texture rather
 * than a smooth CSS gradient.
 */
function makeSkyTexture(colors) {
  const canvas = document.createElement('canvas');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const g = canvas.getContext('2d');
  const img = g.createImageData(VIEW_W, VIEW_H);
  const data = img.data;
  const bands = colors.map(hexToRgb);

  for (let y = 0; y < VIEW_H; y++) {
    const t = y / (VIEW_H - 1);
    const f = t * (bands.length - 1);
    const i0 = Math.min(bands.length - 1, Math.floor(f));
    const i1 = Math.min(bands.length - 1, i0 + 1);
    const frac = f - i0;
    for (let x = 0; x < VIEW_W; x++) {
      const threshold = (BAYER[y & 3][x & 3] + 0.5) / 16;
      const takeNext = frac > threshold;
      const a = bands[takeNext ? i1 : i0];
      const o = (y * VIEW_W + x) * 4;
      data[o] = a[0];
      data[o + 1] = a[1];
      data[o + 2] = a[2];
      data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------- blocks

/** Seven block kinds x six variants, each painted from positional noise then cached. */
function makeBlockSprites() {
  const out = [];
  for (let id = 0; id < BLOCKS.length; id++) {
    const variants = [];
    if (id === 0) {
      out.push(variants);
      continue;
    }
    for (let v = 0; v < 6; v++) variants.push(makeBlockSprite(id, v));
    out.push(variants);
  }
  return out;
}

function makeBlockSprite(id, variant) {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const g = canvas.getContext('2d');
  const block = BLOCKS[id];
  const colors = block.colors;
  const seed = id * 71 + variant * 19;

  if (id === LANTERN) {
    g.fillStyle = '#2a1c2e';
    g.fillRect(0, 1, 8, 6);
    g.fillStyle = '#4a2f3a';
    g.fillRect(1, 0, 6, 1);
    g.fillRect(1, 7, 6, 1);
    g.fillRect(1, 1, 1, 6);
    g.fillRect(6, 1, 1, 6);
    g.fillStyle = colors[1];
    g.fillRect(2, 2, 4, 4);
    g.fillStyle = colors[0];
    g.fillRect(3, 2, 2, 3);
    g.fillStyle = '#fff3cf';
    g.fillRect(3, 3, 1, 1);
    return canvas;
  }

  if (id === WATER) {
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const band = Math.sin((y + variant * 1.7) * 0.9) * 0.5 + 0.5;
        const pick = hashUnit(x, y + variant * 8, 33);
        g.fillStyle = colors[pick < band * 0.7 ? 1 : pick < 0.18 ? 2 : 0];
        g.fillRect(x, y, 1, 1);
      }
    }
    g.fillStyle = rgba(PALETTE.waterTop, 0.35);
    g.fillRect(0, 0, 8, 1);
    return canvas;
  }

  if (id === PLANK) {
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x += 2) {
        const grain = noise1(x * 0.9 + variant * 3.1, 12) * 0.6 + hashUnit(x >> 1, y >> 1, seed) * 0.4;
        g.fillStyle = colors[grain < 0.34 ? 1 : grain > 0.74 ? 2 : 0];
        g.fillRect(x, y, 2, 2);
      }
    }
    g.fillStyle = '#7d5530';
    g.fillRect(0, 3, 8, 1);
    g.fillRect(0, 7, 8, 1);
    g.fillStyle = '#d3a971';
    g.fillRect(0, 0, 8, 1);
    return canvas;
  }

  if (id === TURF) {
    // Grass cap over a dark soil body: the block reads as a slice of island crust.
    const soil = BLOCKS[2].colors;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const n = noise2(((x >> 1) + variant * 2.5) * 1.4, (y >> 1) * 1.4, 7);
        let color;
        if (y < 2) color = colors[n < 0.45 ? 1 : n > 0.68 ? 2 : 0];
        else color = soil[n < 0.4 ? 1 : n > 0.7 ? 2 : 0];
        g.fillStyle = color;
        g.fillRect(x, y, 1, 1);
      }
    }
    g.fillStyle = '#c4e9a0';
    for (let x = 0; x < TILE; x++) {
      if (hashUnit(x, variant, 41) > 0.55) g.fillRect(x, 0, 1, 1);
    }
    g.fillStyle = 'rgba(40, 24, 34, 0.35)';
    g.fillRect(0, 7, 8, 1);
    return canvas;
  }

  // Stone, soil and sand: clustered mottling with a darker base and a few bright grains.
  const crack = id === STONE ? 2 : 0;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const n = noise2(((x >> 1) + variant * 1.7) * 0.8, ((y >> 1) + variant) * 0.8, seed);
      const grain = hashUnit(x >> 1, (y >> 1) + variant * 7, seed);
      let tone = n < 0.36 ? 1 : n > 0.66 ? 2 : 0;
      if (crack && grain > 0.94) tone = 1;
      if (id === SAND && grain > 0.9) tone = 2;
      g.fillStyle = colors[tone];
      g.fillRect(x, y, 1, 1);
    }
  }
  g.fillStyle = 'rgba(24, 16, 30, 0.28)';
  g.fillRect(0, 7, 8, 1);
  g.fillRect(7, 0, 1, 8);
  g.fillStyle = 'rgba(255, 244, 226, 0.10)';
  g.fillRect(0, 0, 8, 1);
  return canvas;
}

// ---------------------------------------------------------------- clouds and far islands

function makeClouds() {
  const rng = makeRng(4159);
  const layers = [[], []];
  for (let i = 0; i < 8; i++) {
    layers[0].push({
      x: rng.range(0, 1120),
      y: rng.range(20, 96),
      w: rng.range(52, 128),
      h: rng.range(5, 10),
      lit: rng.chance(0.75),
    });
  }
  for (let i = 0; i < 6; i++) {
    layers[1].push({
      x: rng.range(0, 1120),
      y: rng.range(62, 138),
      w: rng.range(36, 92),
      h: rng.range(7, 14),
      lit: rng.chance(0.6),
    });
  }
  return layers;
}

function makeFarIslands() {
  const rng = makeRng(8081);
  const out = [];
  // Four small neighbours in the parallax span, spaced so two sit in the side sky of the
  // staged scenes and never overlap the player's corner of the frame.
  for (const [index, x] of [120, 500, 880, 1180].entries()) {
    out.push({
      x: x + rng.range(-22, 22),
      y: rng.range(56, 76),
      w: rng.range(38, 74),
      depth: rng.range(9, 19),
      seed: 300 + index * 17,
      far: index % 3 !== 1,
    });
  }
  return out;
}

// ---------------------------------------------------------------- renderer

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingEnabled = false;

  let skyDusk = null;
  let skyDawn = null;
  let blockSprites = null;
  let glowSprite = null;
  const clouds = makeClouds();
  const farIslands = makeFarIslands();
  const particles = [];
  let moteClock = 0;
  let clock = 0;
  const MAX_PARTICLES = 240;

  function ensureAssets() {
    if (skyDusk === null) {
      skyDusk = makeSkyTexture(PALETTE.sky);
      skyDawn = makeSkyTexture(PALETTE.dawn);
      blockSprites = makeBlockSprites();
      glowSprite = makeGlowSprite();
    }
  }

  function makeGlowSprite() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, rgba(PALETTE.lanternLight, 0.85));
    grad.addColorStop(0.35, rgba('#ffb877', 0.34));
    grad.addColorStop(1, 'rgba(255,150,90,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return c;
  }

  // ------------------------------------------------------------ particles

  function emit(p) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    p.life = p.life ?? 0.5;
    p.max = p.life;
    particles.push(p);
  }

  /** A dig burst: block-coloured chips thrown away from the cell. */
  function chips(tx, ty, id, count = 9) {
    const colors = BLOCKS[id].colors.length ? BLOCKS[id].colors : ['#c9ab7c'];
    for (let i = 0; i < count; i++) {
      const a = hashUnit(tx * 13 + i, ty * 7, 3) * Math.PI * 2;
      const speed = 18 + hashUnit(i, tx + ty, 9) * 58;
      emit({
        x: (tx + 0.5) * TILE,
        y: (ty + 0.5) * TILE,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 22,
        grav: 1,
        drag: 2.4,
        size: hashUnit(i, ty, 11) > 0.7 ? 2 : 1,
        color: colors[Math.floor(hashUnit(i, tx, 5) * colors.length)],
        life: 0.32 + hashUnit(i, tx, 7) * 0.4,
      });
    }
  }

  /** Debris for a placed block: a small puff, no gravity. */
  function puff(tx, ty, color = '#d9c6b0', count = 5) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      emit({
        x: (tx + 0.5) * TILE,
        y: (ty + 0.5) * TILE,
        vx: Math.cos(a) * 12,
        vy: Math.sin(a) * 12,
        grav: 0.2,
        drag: 4,
        size: 1,
        color,
        life: 0.22,
      });
    }
  }

  /** Sparkles for a beacon lighting. */
  function sparkle(tx, ty, count = 22) {
    for (let i = 0; i < count; i++) {
      const a = hashUnit(i, tx, 21) * Math.PI * 2;
      const speed = 14 + hashUnit(i, ty, 22) * 46;
      emit({
        x: (tx + 0.5) * TILE,
        y: (ty + 0.5) * TILE,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        grav: -0.12,
        drag: 1.6,
        size: 1,
        color: i % 3 === 0 ? '#fff3cf' : PALETTE.lanternLight,
        glow: true,
        life: 0.5 + hashUnit(i, tx, 23) * 0.6,
      });
    }
  }

  /** The upward (or downward) blast when gravity flips. */
  function flipBurst(x, y, dir) {
    for (let i = 0; i < 26; i++) {
      const a = hashUnit(i, 4, 31) * Math.PI * 2;
      emit({
        x: x + Math.cos(a) * 10,
        y: y + Math.sin(a) * 14,
        vx: Math.cos(a) * (20 + hashUnit(i, 5, 32) * 50),
        vy: -dir * (26 + hashUnit(i, 6, 33) * 84),
        grav: 0.25,
        drag: 1.2,
        size: hashUnit(i, 7, 34) > 0.6 ? 2 : 1,
        color: i % 4 === 0 ? PALETTE.hollowGlow : PALETTE.mote,
        glow: true,
        life: 0.5 + hashUnit(i, 8, 35) * 0.5,
      });
    }
  }

  function updateParticles(dt, dir) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += 240 * (p.grav ?? 1) * dir * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = 1 - Math.min(0.9, (p.drag ?? 2) * dt);
      p.vx *= drag;
      p.vy *= drag;
    }
  }

  function drawParticles(g, cam) {
    // Called inside the camera transform, so particle positions are already world-space.
    g.save();
    for (const p of particles) {
      const alpha = clamp(p.life / p.max, 0, 1);
      if (
        p.x < cam.x - 8 ||
        p.x > cam.x + VIEW_W + 8 ||
        p.y < cam.y - 8 ||
        p.y > cam.y + VIEW_H + 8
      ) {
        continue;
      }
      g.globalAlpha = alpha;
      g.fillStyle = p.color;
      g.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    g.restore();
  }

  // ------------------------------------------------------------ camera helpers

  function applyCamera(g, cam) {
    const shake = cam.shake ?? 0;
    const sx = shake > 0 ? (hashUnit(Math.floor(clock * 62), 3, 41) - 0.5) * shake : 0;
    const sy = shake > 0 ? (hashUnit(Math.floor(clock * 62), 7, 42) - 0.5) * shake : 0;
    g.translate(VIEW_W / 2 + sx, VIEW_H / 2 + sy);
    if (cam.roll) g.rotate(cam.roll);
    const zoom = cam.zoom ?? 1;
    if (zoom !== 1) g.scale(zoom, zoom);
    g.translate(-VIEW_W / 2, -VIEW_H / 2);
    g.translate(-Math.round(cam.x), -Math.round(cam.y));
  }

  // ------------------------------------------------------------ background layers

  function drawSky(g, game) {
    g.drawImage(skyDusk, 0, 0);
    if (game.dawn > 0) {
      g.globalAlpha = clamp(game.dawn, 0, 1);
      g.drawImage(skyDawn, 0, 0);
      g.globalAlpha = 1;
    }
  }

  function drawClouds(g, cam, time) {
    const drift = time * 3.2;
    const layers = [
      { list: clouds[0], factor: 0.12, color: PALETTE.cloudFar, alpha: 0.5 },
      { list: clouds[1], factor: 0.26, color: PALETTE.cloudNear, alpha: 0.62 },
    ];
    for (const layer of layers) {
      const span = 1120;
      const offset = -((cam.x * layer.factor + drift * layer.factor * 6) % span);
      for (const c of layer.list) {
        let x = c.x + offset;
        if (x > VIEW_W) x -= span;
        if (x < -160) x += span;
        if (x > VIEW_W + 160 || x < -160) continue;
        g.globalAlpha = layer.alpha;
        g.fillStyle = layer.color;
        g.fillRect(Math.round(x), Math.round(c.y), Math.round(c.w), Math.round(c.h * 0.5));
        g.fillRect(Math.round(x + c.w * 0.16), Math.round(c.y - c.h * 0.5), Math.round(c.w * 0.62), Math.round(c.h * 0.6));
        g.fillRect(Math.round(x + c.w * 0.3), Math.round(c.y - c.h * 0.9), Math.round(c.w * 0.3), Math.round(c.h * 0.5));
        if (c.lit) {
          g.fillStyle = PALETTE.cloudLit;
          g.globalAlpha = layer.alpha * 0.55;
          g.fillRect(Math.round(x + c.w * 0.2), Math.round(c.y - c.h * 1.0), Math.round(c.w * 0.4), 1);
        }
      }
    }
    g.globalAlpha = 1;
  }

  function drawFarIslands(g, cam, time) {
    const span = 1290;
    for (const island of farIslands) {
      let x = island.x - cam.x * 0.3 + time * 0.4;
      x = ((x % span) + span) % span;
      if (x > VIEW_W + 40) x -= span;
      if (x < -island.w - 40) x += span;
      if (x > VIEW_W + 40) continue;
      drawFarIsland(g, x, island.y - cam.y * 0.08, island.w, island.depth, island.seed, island.far);
    }
  }

  function drawFarIsland(g, x, baseY, w, depth, seed, far) {
    g.save();
    g.globalAlpha = far ? 0.42 : 0.62;
    g.fillStyle = far ? PALETTE.islandFar : PALETTE.islandNear;
    const step = 4;
    for (let i = 0; i < w; i += step) {
      const t = i / w;
      const dome = Math.sin(t * Math.PI);
      const top = baseY - dome * depth * 0.55 - noise1(i * 0.09, seed) * 6;
      const bottom = baseY + dome * depth;
      g.fillRect(Math.round(x + i), Math.round(top), step, Math.max(2, Math.round(bottom - top)));
    }
    // A couple of hanging nubs so the silhouette reads as floating rock.
    g.fillRect(Math.round(x + w * 0.28), Math.round(baseY + depth * 0.6), 6, 10);
    g.fillRect(Math.round(x + w * 0.62), Math.round(baseY + depth * 0.42), 4, 7);
    g.globalAlpha *= 0.5;
    g.fillStyle = PALETTE.cloudLit;
    g.fillRect(Math.round(x + w * 0.2), Math.round(baseY - depth * 0.42), Math.round(w * 0.6), 1);
    g.restore();
  }

  // ------------------------------------------------------------ the hollow

  function drawHollow(g, world, cam, time) {
    const front = world.hollow.left * TILE;
    const back = world.hollow.right * TILE;
    // The void is a torn band through the rock, not a screen-wide wall: it fades out above
    // the crown and below the belly, so open sky keeps showing around it.
    const bandTop = world.island.top * TILE - 10;
    const bandBottom = (world.island.bottom + 1) * TILE + 16;
    const height = Math.max(48, bandBottom - bandTop);

    drawVoidSide(g, front, cam, time, 17, bandTop, height, false);
    drawVoidSide(g, back, cam, time, 29, bandTop, height, true);

    // Teal sparks peeling off the two edges, so the void reads as alive.
    g.save();
    for (let i = 0; i < 8; i++) {
      const left = i % 2 === 0;
      const x = (left ? front : back) + (left ? 2 : -2);
      const y = bandTop + ((hashUnit(i, 3, 91) * height + time * 11) % height);
      if (y < cam.y - 6 || y > cam.y + VIEW_H + 6) continue;
      g.globalAlpha = 0.22 + 0.4 * Math.abs(Math.sin(time * 1.7 + i * 0.9));
      g.fillStyle = PALETTE.hollowGlow;
      g.fillRect(Math.round(x), Math.round(y), 1, 2);
    }
    g.restore();
  }

  function drawVoidSide(g, x, cam, time, seed, bandTop, height, mirror) {
    const edgeAt = (y) =>
      mirror
        ? x - (noise1(y * 0.05 + time * 0.35, seed) - 0.5) * 10 - (Math.sin(y * 0.19 - time * 1.2) > 0.9 ? 4 : 0)
        : x + (noise1(y * 0.05 + time * 0.35, seed) - 0.5) * 10 + (Math.sin(y * 0.21 - time * 1.4) > 0.9 ? 4 : 0);
    const far = mirror ? cam.x + VIEW_W + 60 : cam.x - 60;
    const bandBottom = bandTop + height;
    const steps = Math.max(6, Math.ceil(height / 6));

    g.save();
    g.beginPath();
    g.moveTo(far, bandTop);
    for (let i = 0; i <= steps; i++) {
      const y = bandTop + (height * i) / steps;
      g.lineTo(edgeAt(y), y);
    }
    g.lineTo(far, bandBottom);
    g.closePath();

    // A soft shadow that is deepest at the eaten edge and thins outward: the void reads as
    // a shadow over the sky, not a flat black wall filling the frame.
    const body = g.createLinearGradient(0, bandTop, 0, bandBottom);
    body.addColorStop(0, 'rgba(22,29,44,0)');
    body.addColorStop(0.18, 'rgba(22,29,44,0.34)');
    body.addColorStop(0.5, 'rgba(18,24,37,0.5)');
    body.addColorStop(0.82, 'rgba(22,29,44,0.34)');
    body.addColorStop(1, 'rgba(22,29,44,0)');
    g.fillStyle = body;
    g.fill();

    const inward = g.createLinearGradient(mirror ? x + 150 : x - 150, 0, mirror ? x - 4 : x + 4, 0);
    inward.addColorStop(0, 'rgba(14,18,29,0)');
    inward.addColorStop(0.72, 'rgba(14,18,29,0.22)');
    inward.addColorStop(1, 'rgba(10,14,23,0.4)');
    g.fillStyle = inward;
    g.fill();

    // Teal rim: a soft haze and a bright thread where the void meets stone.
    g.lineWidth = 6;
    g.strokeStyle = rgba(PALETTE.hollowGlow, 0.14 + Math.sin(time * 3.7) * 0.035);
    strokeVoidEdge(g, edgeAt, bandTop, height, steps);
    g.lineWidth = 1;
    g.strokeStyle = rgba(PALETTE.hollowGlow, 0.78);
    strokeVoidEdge(g, edgeAt, bandTop, height, steps);
    g.restore();
  }

  function strokeVoidEdge(g, edgeAt, bandTop, height, steps) {
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const y = bandTop + (height * i) / steps;
      if (i === 0) g.moveTo(edgeAt(y), y);
      else g.lineTo(edgeAt(y), y);
    }
    g.stroke();
  }

  // ------------------------------------------------------------ world

  function drawBlocks(g, game) {
    const world = game.world;
    const cam = game.camera;
    const time = game.time;
    const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1);
    const x1 = Math.min(world.w - 1, Math.floor((cam.x + VIEW_W) / TILE) + 1);
    const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1);
    const y1 = Math.min(world.h - 1, Math.floor((cam.y + VIEW_H) / TILE) + 1);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const id = getBlock(world, x, y);
        if (id === 0) continue;
        const sx = x * TILE;
        const sy = y * TILE;
        const sprite = blockSprites[id][hash2(x, y, world.seed) % 6];
        g.drawImage(sprite, sx, sy);
        const above = getBlock(world, x, y - 1);

        if (id === TURF && above === 0) {
          g.fillStyle = rgba(PALETTE.grassLit, 0.25);
          g.fillRect(sx, sy, TILE, 1);
          if (hashUnit(x, y, 61) > 0.6) g.fillRect(sx + 2, sy - 1, 1, 1);
        }
        if (id === WATER && above === 0) {
          const wave = Math.sin(time * 2.4 + x * 0.8) * 0.5 + 0.5;
          g.fillStyle = rgba(PALETTE.waterTop, 0.35 + wave * 0.25);
          g.fillRect(sx, sy, TILE, 1);
          g.fillStyle = rgba('#e6f4fa', 0.18);
          g.fillRect(sx + Math.round(wave * 5), sy, 2, 1);
        }
        if (id === LANTERN) {
          const flick = 0.78 + Math.sin(time * 7 + x * 3.1 + y) * 0.12;
          g.globalAlpha = flick;
          g.drawImage(glowSprite, sx - 20, sy - 20, 48, 48);
          g.globalAlpha = 1;
        }
      }
    }

    // Socket mouths: a waiting teal wick, or a beacon burning bright enough to cast light.
    for (const socket of world.sockets) {
      const sx = socket.openX * TILE;
      const sy = socket.openY * TILE;
      if (sx < cam.x - TILE * 6 || sx > cam.x + VIEW_W + TILE * 6 || sy < cam.y - TILE * 6 || sy > cam.y + VIEW_H + TILE * 6) continue;
      if (socket.lit) drawBeaconGlow(g, sx, sy, time);
      else drawSocket(g, sx, sy, time, socket.side);
    }
  }

  function drawBeaconGlow(g, sx, sy, time) {
    const cx = sx + TILE / 2;
    const cy = sy + TILE / 2;
    const pulse = 0.82 + Math.sin(time * 3.1 + sx * 0.1) * 0.18;

    // Additive light: a wide warm halo, a tighter core, and a soft shaft rising into the sky.
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.42 * pulse;
    g.drawImage(glowSprite, cx - 44, cy - 44, 88, 88);
    g.globalAlpha = 0.3 * pulse;
    g.drawImage(glowSprite, cx - 20, cy - 20, 40, 40);
    g.restore();

    const shaft = g.createLinearGradient(0, cy - 34, 0, cy + 4);
    shaft.addColorStop(0, 'rgba(255, 214, 150, 0)');
    shaft.addColorStop(1, `rgba(255, 214, 150, ${0.13 * pulse})`);
    g.fillStyle = shaft;
    g.fillRect(cx - 6, cy - 34, 12, 38);

    g.globalAlpha = Math.min(1, 0.85 * pulse);
    g.fillStyle = '#ffd79a';
    g.fillRect(cx - 1, cy - 2, 3, 3);
    g.fillStyle = '#fff3cf';
    g.fillRect(cx, cy - 1, 1, 1);
    g.globalAlpha = 1;
  }

  function drawSocket(g, sx, sy, time, side) {
    const pulse = 0.55 + Math.sin(time * 2.2) * 0.25;
    g.fillStyle = '#22313a';
    g.fillRect(sx + 1, sy + 3, 6, 5);
    g.fillStyle = '#39525a';
    g.fillRect(sx + 1, sy + 2, 6, 1);
    g.fillStyle = '#16222a';
    g.fillRect(sx + 2, sy + 4, 4, 3);
    g.fillStyle = rgba(PALETTE.hollowGlow, pulse);
    g.fillRect(sx + 3, sy + 5, 2, 1);
    g.fillStyle = rgba(PALETTE.hollowGlow, pulse * 0.5);
    const lift = side === 'top' ? -2 : 4;
    g.fillRect(sx + 3, sy + 3 + lift, 2, 1);
    g.globalAlpha = pulse * 0.35;
    g.drawImage(glowSprite, sx - 12, sy + 4 - 18, 32, 32);
    g.globalAlpha = 1;
  }

  function drawPlayer(g, player, time, inverted) {
    const cx = Math.round(player.x + player.w / 2);
    const walk = player.walkPhase ?? 0;
    const moving = Math.abs(player.vx) > 4;
    const idleBob = moving ? 0 : Math.round(Math.sin(time * 2.2) * 0.6);
    // Feet (or, upside down, the head touching the ceiling) anchor the sprite, so the little
    // lamplighter stays planted while the pose turns over. Drawn at 2x for a readable figure.
    const anchorY = Math.round(inverted ? player.y : player.y + player.h) + (inverted ? 0 : idleBob);
    const S = 3;

    // Lantern halo first, in world space, so it glows behind the coat instead of tinting it.
    g.save();
    const flick = 0.72 + Math.sin(time * 8.4) * 0.12;
    g.globalAlpha = 0.6 * flick;
    const hx = cx + (player.facing < 0 ? -10 : 10);
    const hy = anchorY + (inverted ? -18 : -10);
    g.drawImage(glowSprite, hx - 24, hy - 24, 48, 48);
    g.restore();

    g.save();
    g.translate(cx, anchorY);
    if (inverted) g.scale(1, -1);
    if ((player.facing ?? 1) < 0) g.scale(-1, 1);
    g.scale(S, S);

    const U = PLAYER.coat;
    const D = PLAYER.coatDark;
    const SK = PLAYER.skin;
    const H = PLAYER.hat;
    const boot = '#2f2138';
    const trouser = '#3b2a48';
    const rect = (x, y, w, h, c) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };

    // A dark silhouette under the body so the lamplighter reads against both stone and sky.
    const OL = '#241a2c';
    rect(-4, -9, 8, 6, OL);
    rect(-3, -12, 7, 4, OL);
    rect(-5, -13, 10, 2, OL);
    rect(-3, -3, 2, 3, OL);
    rect(1, -3, 2, 3, OL);
    rect(4, -7, 3, 4, OL);

    if (!inverted) {
      // Legs with a two-frame walk, boots planted on the ground.
      const frame = Math.floor(walk) % 2;
      const swing = moving ? (frame === 0 ? 1 : -1) : 0;
      rect(-3 + swing, -3, 2, 2, trouser);
      rect(1 - swing, -3, 2, 2, trouser);
      rect(-3 + swing, -1, 2, 1, boot);
      rect(1 - swing, -1, 2, 1, boot);

      // Coat body, collar and belt.
      rect(-3, -8, 6, 5, U);
      rect(-3, -8, 1, 5, D);
      rect(-2, -8, 4, 1, D);
      rect(-3, -5, 6, 1, '#7f3f3c');
      rect(0, -5, 1, 1, '#f0c07a');

      // Arm swinging forward, gloved hand.
      rect(3, -7 + (moving ? swing : 0), 1, 3, U);
      rect(3, -4 + (moving ? swing : 0), 1, 1, SK);

      // Head, eye, cheek, then the wide-brim hat.
      rect(-2, -11, 5, 3, SK);
      rect(-2, -9, 1, 1, 'rgba(226,150,120,0.55)');
      rect(1, -10, 1, 1, '#3a2430');
      rect(-4, -12, 8, 1, H);
      rect(-2, -14, 4, 2, H);
      rect(-2, -14, 4, 1, '#5a4163');
    } else {
      // Upside down: legs splayed against the ceiling, coat hanging away from it, arms wide.
      rect(-3, -2, 2, 2, trouser);
      rect(1, -2, 2, 2, trouser);
      rect(-4, -1, 2, 1, boot);
      rect(2, -1, 2, 1, boot);

      rect(-3, -8, 6, 5, U);
      rect(-3, -8, 1, 5, D);
      rect(-3, -6, 6, 1, '#7f3f3c');
      rect(0, -6, 1, 1, '#f0c07a');

      // Arms out for balance, one holding the lantern hook.
      rect(-5, -7, 2, 1, U);
      rect(-6, -7, 1, 1, SK);
      rect(3, -7, 2, 1, U);
      rect(5, -7, 1, 1, SK);

      // The coat tail and scarf flutter up toward the sky above the island.
      const flutter = Math.round(Math.sin(time * 9));
      rect(-2, -9, 4, 1, D);
      rect(-3 + flutter, -10, 2, 1, D);
      rect(2 - flutter, -10, 2, 1, U);

      // Head below the body, hat brim dangling.
      rect(-2, -11, 5, 3, SK);
      rect(1, -10, 1, 1, '#3a2430');
      rect(-4, -13, 8, 1, H);
      rect(-2, -15, 4, 2, H);
      rect(-2, -15, 4, 1, '#5a4163');
    }

    // The lantern, always on the forward side, with a hot little core.
    rect(4, -6, 2, 3, '#3a2a33');
    rect(4, -5, 1, 1, PLAYER.lamp);
    g.restore();
  }

  // ------------------------------------------------------------ frame

  function draw(game, dt = 0) {
    ensureAssets();
    clock += dt;
    const g = ctx;
    const cam = game.camera;
    g.imageSmoothingEnabled = false;

    drawSky(g, game);
    drawClouds(g, cam, game.time);
    drawFarIslands(g, cam, game.time);

    g.save();
    applyCamera(g, cam);
    drawHollow(g, game.world, cam, game.time);
    drawBlocks(g, game);
    drawPlayer(g, game.player, game.time, game.gravity.inverted);
    drawParticles(g, cam);
    if (game.hover) drawHover(g, game.hover, game.time);
    g.restore();

    // Air motes drift through the frame; a little life even when nothing happens.
    moteClock += dt;
    while (moteClock > 0.16) {
      moteClock -= 0.16;
      if (particles.length < 60) {
        emit({
          x: cam.x + hashUnit(Math.floor(clock * 40), 1, 71) * VIEW_W,
          y: cam.y + hashUnit(Math.floor(clock * 40), 2, 72) * VIEW_H,
          vx: 3 + hashUnit(3, 4, 73) * 5,
          vy: -2 - hashUnit(5, 6, 74) * 4,
          grav: 0,
          drag: 0.4,
          size: 1,
          color: PALETTE.mote,
          life: 2.4,
        });
      }
    }

    drawScreenEffects(g, game);
  }

  function drawHover(g, hover, time) {
    const sx = hover.x * TILE;
    const sy = hover.y * TILE;
    const color = hover.valid ? PALETTE.text : PALETTE.danger;
    g.globalAlpha = 0.34 + Math.sin(time * 5) * 0.08;
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
    g.globalAlpha = 0.9;
    g.fillStyle = color;
    g.fillRect(sx - 1, sy - 1, 3, 1);
    g.fillRect(sx - 1, sy - 1, 1, 3);
    g.fillRect(sx + TILE - 2, sy + TILE - 2, 3, 1);
    g.fillRect(sx + TILE - 2, sy + TILE - 2, 1, 3);
    g.globalAlpha = 1;
  }

  function drawScreenEffects(g, game) {
    // Breathing vignette: a soft dark frame that swells as the breath runs out.
    const breath = game.gravity ? game.gravity.breath : 1;
    const airless = game.gravity && game.gravity.inverted ? 1 - breath : 0;
    const tension = clamp(airless * 0.55 + (game.vignette ?? 0), 0, 1);
    if (tension > 0.01) {
      const grad = g.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 70, VIEW_W / 2, VIEW_H / 2, 280);
      grad.addColorStop(0, 'rgba(8, 6, 14, 0)');
      grad.addColorStop(1, `rgba(8, 6, 14, ${0.55 * tension})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, VIEW_W, VIEW_H);
      if (game.flashColor) {
        g.globalAlpha = 0.18 * tension;
        g.fillStyle = game.flashColor;
        g.fillRect(0, 0, VIEW_W, VIEW_H);
        g.globalAlpha = 1;
      }
    }
    // Dawn warms the corners from below.
    if (game.dawn > 0.01) {
      const warm = g.createLinearGradient(0, VIEW_H, 0, VIEW_H * 0.35);
      warm.addColorStop(0, `rgba(255, 196, 140, ${0.28 * game.dawn})`);
      warm.addColorStop(1, 'rgba(255, 196, 140, 0)');
      g.fillStyle = warm;
      g.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  return {
    ctx,
    draw,
    updateParticles,
    chips,
    puff,
    sparkle,
    flipBurst,
    get particleCount() {
      return particles.length;
    },
    clearParticles() {
      particles.length = 0;
    },
  };
}
