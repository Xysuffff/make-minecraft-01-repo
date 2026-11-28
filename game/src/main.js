// HOLLOWFALL — boot, canvas scaling, the fixed-step loop, and the rules that tie the modules
// together. Simulation only ever advances in 1/60s steps with an accumulator; rendering can run
// at any refresh rate. `?seed=` picks the island, `?shot=` stages a frozen scene for capture.

import {
  TILE,
  VIEW_W,
  VIEW_H,
  STEP,
  MAX_STEPS,
  DEFAULT_SEED,
  CAMERA,
  PALETTE,
  SCORE_PER_BEACON,
  SCORE_PER_SECOND,
  LANTERN,
} from './config.js';
import { parseSeed } from './random.js';
import {
  createWorld,
  tickWorld,
  allBeaconsLit,
  isSolid,
} from './world.js';
import { createGravity, updateGravity, flip, resetGravity } from './gravity.js';
import {
  createPlayer,
  resetPlayer,
  updatePlayer,
  digAt,
  placeAt,
  selectSlot,
  playerCenter,
} from './player.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { drawHud, drawTitle, drawEnd } from './hud.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const stage = document.getElementById('stage');
const query = window.location.search;
const params = new URLSearchParams(query);
const shotParam = params.get('shot');
const baseSeed = parseSeed(query, DEFAULT_SEED);

const renderer = createRenderer(canvas);
const audio = createAudio();
const input = createInput(canvas);
const shotMode = shotParam !== null && shotParam !== '';

const game = {
  canvas,
  renderer,
  audio,
  input,
  seed: baseSeed,
  world: null,
  gravity: null,
  player: null,
  camera: { x: 0, y: 0, roll: 0, rollVel: 0, shake: 0, zoom: 1 },
  status: 'title',
  time: 0,
  score: 0,
  dawn: 0,
  endAlpha: 0,
  vignette: 0,
  flashColor: null,
  failReason: '',
  toast: null,
  muted: false,
  hover: null,
  pointer: null,
  stats: { flips: 0, broken: 0, placed: 0 },
  shot: shotParam || null,
  animTime: 0,
  snapCamera: (snap) => snapCamera(!!snap),
};

// ---------------------------------------------------------------- scaling

function resize() {
  if (!stage) return;
  const vw = window.innerWidth || VIEW_W;
  const vh = window.innerHeight || VIEW_H;
  const raw = Math.min(vw / VIEW_W, vh / VIEW_H);
  // Full-bleed first: 1280x720 lands on exactly 2.666x. Snap to whole pixels when close, so
  // a 1920x1080 window gets a perfectly even 4x instead of 4.0001?
  const nearest = Math.round(raw);
  const scale = Math.abs(raw - nearest) < 0.04 ? nearest : raw;
  stage.style.transform = `scale(${scale})`;
  document.documentElement.style.setProperty('--scale', String(scale));
}

window.addEventListener('resize', resize);

// ---------------------------------------------------------------- run setup

function buildRun(seed, status = 'title') {
  game.seed = seed;
  game.world = createWorld(seed);
  game.gravity = createGravity();
  game.player = createPlayer(game.world);
  game.camera = { x: 0, y: 0, roll: 0, rollVel: 0, shake: 0, zoom: 1 };
  game.status = status;
  game.time = 0;
  game.score = 0;
  game.dawn = 0;
  game.endAlpha = 0;
  game.vignette = 0;
  game.flashColor = null;
  game.failReason = '';
  game.warnedHalf = false;
  game.toast = null;
  game.hover = null;
  game.pointer = null;
  game.stats = { flips: 0, broken: 0, placed: 0 };
  renderer.clearParticles();
  snapCamera(true);
}

function beginPlay() {
  resetGravity(game.gravity);
  resetPlayer(game.player, game.world);
  game.status = 'play';
  game.time = 0;
  game.score = 0;
  game.dawn = 0;
  game.endAlpha = 0;
  game.toast = { text: 'LIGHT THE SIX SOCKETS', life: 3, color: PALETTE.text };
  snapCamera(true);
  audio.unlock();
  audio.ui();
}

function restart() {
  const next = (game.seed + 1) >>> 0;
  buildRun(next || 1, 'play');
  game.toast = { text: `SEED ${game.seed}`, life: 2.4, color: PALETTE.textDim };
  snapCamera(true);
  audio.unlock();
  audio.ui();
}

// ---------------------------------------------------------------- camera

function snapCamera(snap) {
  updateCamera(0, snap);
}

function updateCamera(dt, snap = false) {
  if (!game.world || !game.player) return;
  const cam = game.camera;
  const p = game.player;
  const look = (p.facing ?? 1) * CAMERA.lookAhead;
  const targetX = p.x + p.w / 2 + look - VIEW_W / 2;
  // Frame the island as a whole: its crown near the top of the view, open sky under its
  // belly, so it reads as floating rock rather than ground along the bottom edge. When the
  // player drops under the island (the flip) or climbs well above it, lean their way instead.
  const isleTop = game.world.island.top * TILE;
  const isleBottom = (game.world.island.bottom + 1) * TILE;
  const padTop = clamp((VIEW_H - (isleBottom - isleTop)) * 0.5, 26, 72);
  const framedY = isleTop - padTop;
  const playerCenterY = p.y + p.h / 2;
  const islandMid = isleTop + (isleBottom - isleTop) * 0.62;
  const underY = playerCenterY - VIEW_H * 0.52;
  const aboveY = playerCenterY - VIEW_H * 0.6;
  const targetY =
    playerCenterY > islandMid ? underY : p.y + p.h < isleTop ? aboveY : framedY;
  const maxX = game.world.w * TILE - VIEW_W;
  const maxY = game.world.h * TILE - VIEW_H;
  const tx = clamp(targetX, 0, maxX);
  const ty = clamp(targetY, 0, maxY);

  if (snap) {
    cam.x = tx;
    cam.y = ty;
    cam.roll = 0;
    cam.rollVel = 0;
  } else {
    const k = 1 - Math.exp(-CAMERA.smooth * dt);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    cam.roll += cam.rollVel * dt;
    cam.rollVel += (-92 * cam.roll - 13 * cam.rollVel) * dt;
    cam.shake = Math.max(0, cam.shake - 12 * dt);
  }
}

// ---------------------------------------------------------------- helpers

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function setToast(text, color = PALETTE.text) {
  game.toast = { text, life: 2.4, color };
}

function playerTile() {
  const p = game.player;
  return { x: Math.floor((p.x + p.w / 2) / TILE), y: Math.floor((p.y + p.h / 2) / TILE) };
}

function supportUnderPlayer() {
  const p = game.player;
  const world = game.world;
  const x0 = Math.floor(p.x / TILE);
  const x1 = Math.floor((p.x + p.w - 0.001) / TILE);
  const y0 = Math.floor((p.y + p.h) / TILE);
  for (let ty = y0; ty < Math.min(world.h, y0 + 12); ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (isSolid(world, tx, ty)) return true;
    }
  }
  return false;
}

function inReach(tx, ty, reachTiles) {
  const c = playerCenter(game.player);
  const dx = (tx + 0.5) * TILE - c.x;
  const dy = (ty + 0.5) * TILE - c.y;
  return dx * dx + dy * dy <= reachTiles * reachTiles * TILE * TILE;
}

// ---------------------------------------------------------------- actions

function doFlip() {
  if (game.status !== 'play') return;
  const result = flip(game.gravity);
  if (result === null) {
    audio.empty();
    return;
  }
  game.stats.flips++;
  game.vignette = 0.5;
  game.flashColor = result === -1 ? '#7fd6cf' : '#ffb178';
  game.camera.rollVel += result === -1 ? 3.2 : -3.2;
  game.camera.shake = 3;
  const c = playerCenter(game.player);
  renderer.flipBurst(c.x, c.y, result);
  audio.flip();
}

function onSnapBack() {
  game.vignette = 0.5;
  game.flashColor = '#ffb178';
  game.camera.shake = 3.5;
  const c = playerCenter(game.player);
  renderer.flipBurst(c.x, c.y, 1);
  audio.snap();
  if (!game.player.onGround && !supportUnderPlayer()) {
    fail('YOUR BREATH RAN OUT IN THE OPEN SKY');
  }
}

function fail(reason) {
  if (game.status !== 'play') return;
  game.status = 'fail';
  game.failReason = reason;
  game.endAlpha = 0;
  game.vignette = 0.6;
  game.flashColor = PALETTE.danger;
  game.camera.shake = 5;
  game.score = computeScore();
  audio.fail();
}

function win() {
  if (game.status !== 'play') return;
  game.status = 'dawn';
  game.endAlpha = 0;
  game.score = computeScore();
  audio.dawn();
  for (const socket of game.world.sockets) {
    if (socket.lit) renderer.sparkle(socket.openX, socket.openY, 14);
  }
}

function computeScore() {
  return (
    game.world.beacons * SCORE_PER_BEACON +
    Math.floor(game.time) * SCORE_PER_SECOND
  );
}

function handleWorldEvents(events) {
  let eroded = 0;
  for (const event of events) {
    if (event.type === 'erode') eroded += event.removed ?? 1;
  }
  if (eroded > 0) {
    game.camera.shake = Math.max(game.camera.shake, Math.min(3, 0.5 + eroded * 0.12));
    audio.rumble(eroded / 6);
  }
  if (!game.warnedHalf && game.world.hollow.progress >= 0.5) {
    game.warnedHalf = true;
    setToast('THE HOLLOW IS EATING THE ISLAND', PALETTE.danger);
  }
}

// ---------------------------------------------------------------- pointer

function pointerTile(intent) {
  if (!intent.pointerInside) return null;
  const wx = intent.pointerX + game.camera.x;
  const wy = intent.pointerY + game.camera.y;
  return { x: Math.floor(wx / TILE), y: Math.floor(wy / TILE) };
}

function updateHover(tile) {
  if (!tile || game.status !== 'play') {
    game.hover = null;
    return;
  }
  const inside =
    tile.x >= 0 && tile.y >= 0 && tile.x < game.world.w && tile.y < game.world.h;
  const reach = inReach(tile.x, tile.y, 4.2);
  game.hover = { x: tile.x, y: tile.y, valid: inside && reach };
}

function handleMouse(intent) {
  if (game.status !== 'play' || shotMode) return;
  const tile = pointerTile(intent);
  updateHover(tile);
  if (!tile || !intent.pointerInside) return;
  if (!inReach(tile.x, tile.y, 4.2)) return;

  if (intent.dig) {
    const result = digAt(game.player, game.world, tile.x, tile.y);
    if (result.ok) {
      game.stats.broken++;
      renderer.chips(tile.x, tile.y, result.id, 9);
      audio.dig();
      if (result.id === LANTERN) setToast('LANTERN RECOVERED', PALETTE.lanternLight);
    } else if (result.reason === 'socket') {
      setToast('A SOCKET NEEDS A LANTERN', PALETTE.hollowGlow);
    } else if (result.reason === 'empty' && intent.digPressed) {
      audio.empty();
    }
  }

  if (intent.place) {
    const result = placeAt(game.player, game.world, tile.x, tile.y);
    if (result.ok) {
      game.stats.placed++;
      renderer.puff(tile.x, tile.y, blockDust(result.id), 4);
      audio.place();
      if (result.lit) {
        audio.chime(Math.max(0, game.world.beacons - 1));
        renderer.sparkle(tile.x, tile.y, 26);
        setToast(`BEACON LIT  ${game.world.beacons}/6`, PALETTE.lanternLight);
        game.score = computeScore();
      }
    } else if (result.reason === 'empty') {
      audio.empty();
      setToast('NOTHING LEFT TO PLACE', PALETTE.textDim);
    }
  }
}

function blockDust(id) {
  if (id === LANTERN) return '#ffe0ad';
  if (id === 4) return '#dcc294';
  if (id === 3) return '#837a8c';
  return '#b98a55';
}

// ---------------------------------------------------------------- simulation step

function stepSim(dt, intent) {
  if (game.status !== 'play') return;
  const gravity = game.gravity;
  const beforeDir = gravity.dir;
  const breathEvent = updateGravity(gravity, dt);
  if (gravity.dir !== beforeDir || breathEvent === 'down') {
    if (breathEvent === 'down') onSnapBack();
    if (game.status !== 'play') return;
  }

  updatePlayer(game.player, intent, game.world, gravity, dt);
  const events = tickWorld(game.world, dt, gravity.dir);
  handleWorldEvents(events);
  game.time += dt;
  renderer.updateParticles(dt, gravity.dir);
  game.score = computeScore();
  game.vignette = Math.max(0, game.vignette - dt * 2.2);

  const p = game.player;
  if (p.y > game.world.h * TILE + 24 || p.y + p.h < -24) {
    fail('YOU FELL OUT OF THE SKY');
    return;
  }
  if (game.world.hollow.reachedEnd) {
    fail('THE HOLLOW REACHED THE HEART');
    return;
  }
  if (allBeaconsLit(game.world)) win();
}

// ---------------------------------------------------------------- per-frame actions

function handleActions(intent) {
  if (intent.mute) {
    game.muted = audio.toggleMuted();
  }

  if (game.status === 'title') {
    if (intent.start || intent.flip || intent.jump || intent.restart) {
      audio.unlock();
      beginPlay();
    }
    return;
  }

  if (game.status === 'fail' || game.status === 'dawn') {
    if (intent.restart) restart();
    return;
  }

  if (game.status !== 'play') return;

  if (intent.slot >= 0 && selectSlot(game.player, intent.slot)) {
    audio.ui();
  }
  if (intent.flip) doFlip();
}

// ---------------------------------------------------------------- shots

function init() {
  resize();
  buildRun(baseSeed, 'title');
  game.warnedHalf = false;

  if (shotMode) {
    const staged = stageShot(game, shotParam);
    if (staged) {
      input.setFrozen(true);
      game.shot = staged;
      game.warnedHalf = staged === 'end';
      game.score = computeScore();
      document.body.dataset.shot = staged;
    }
  } else {
    game.time = 0;
  }

  window.addEventListener('pointerdown', () => audio.unlock(), { passive: true });
  window.addEventListener('keydown', () => audio.unlock());

  if (window.__hollowfallSeed) {
    // no-op hook kept for a future seed picker
  }
  window.__game = game;
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- frame

let last = performance.now();
let accumulator = 0;
let shotFrames = 0;
let shotReady = false;

function frame(now) {
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(raw > 0 ? raw : 1 / 60, 0.12);
  game.animTime += dt;

  const intent = input.poll();
  handleActions(intent);

  if (game.status === 'play' && !shotMode) {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < MAX_STEPS) {
      stepSim(STEP, {
        left: intent.left,
        right: intent.right,
        jump: intent.jump && steps === 0,
        jumpHeld: intent.jumpHeld,
      });
      accumulator -= STEP;
      steps++;
      if (game.status !== 'play') break;
    }
    if (steps === MAX_STEPS) accumulator = 0;
    if (game.status === 'play') {
      handleMouse(intent);
      updateCamera(dt);
    } else {
      accumulator = 0;
    }
  } else if (!shotMode) {
    accumulator = 0;
    game.renderer.updateParticles(dt, game.gravity.dir);
    if (game.status === 'title') {
      game.time += dt * 0.4;
    }
  }

  if (game.status === 'fail' || game.status === 'dawn') {
    game.endAlpha = Math.min(1, game.endAlpha + dt * 2.2);
    if (game.status === 'dawn') {
      game.dawn = Math.min(1, game.dawn + dt * 0.5);
      game.camera.y = Math.max(0, game.camera.y - dt * 3.2);
      game.renderer.updateParticles(dt, game.gravity.dir);
    }
  }
  if (game.toast) {
    game.toast.life -= dt;
    if (game.toast.life <= 0) game.toast = null;
  }

  draw(dt);

  if (shotMode) {
    shotFrames++;
    if (shotFrames >= 2 && !shotReady) {
      shotReady = true;
      window.__shotReady = true;
    }
  }

  requestAnimationFrame(frame);
}

function draw(dt) {
  renderer.draw(game, dt);
  if (game.status === 'title') {
    drawTitle(renderer.ctx, game);
  } else {
    drawHud(renderer.ctx, game);
    if (game.status === 'fail' || game.status === 'dawn') {
      if (game.endAlpha > 0 && game.status === 'fail') {
        // Keep the panel planted on the last columns while the fade comes up.
        game.camera.shake = Math.max(0, game.camera.shake - dt * 6);
      }
      drawEnd(renderer.ctx, game);
    }
  }
}

// A tiny guard so a missing canvas fails loudly in the console instead of silently.
if (!canvas || !canvas.getContext) {
  throw new Error('HOLLOWFALL: canvas #game is missing');
}

init();
