// HOLLOWFALL — the gravity switch and the breath that feeds it.
//
// Gravity has two states and one resource. Everything else in the game asks `gravityDir(g)`
// which way is down, and the player, the sand, the water and the hollow all obey the answer.
// The breath drains only while inverted; when it empties, gravity snaps back on its own.

import { GRAVITY } from './config.js';

export const DOWN = 1;
export const UP = -1;

/**
 * A fresh gravity state: upright, full lungs, no flips used.
 *   dir        +1 down, -1 up
 *   breath     0..1, drains inverted, refills upright
 *   inverted   true while the island is upside down
 *   lock       seconds before another flip is accepted
 *   flips      how many times gravity has changed direction
 *   invertedFor seconds spent upside down this flip
 */
export function createGravity() {
  return {
    dir: DOWN,
    breath: 1,
    inverted: false,
    lock: 0,
    flips: 0,
    invertedFor: 0,
    sinceFlip: 0,
  };
}

export function gravityDir(g) {
  return g.dir;
}

export function isInverted(g) {
  return g.inverted;
}

/** What the HUD draws: a breath fraction from 0 to 1. */
export function breathFraction(g) {
  const value = g.breath;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** The arrow glyph for the HUD: ▼ east of the breath bar when down, ▲ when up. */
export function gravityArrow(g) {
  return g.inverted ? '▲' : '▼';
}

export function canFlip(g) {
  if (g.lock > 0) return false;
  return g.inverted || g.breath >= GRAVITY.minBreath;
}

/**
 * The SPACE action. Flips up when upright (spending breath), or snaps back down early when
 * already inverted. Returns the new direction, or null when the flip was refused.
 */
export function flip(g) {
  if (!canFlip(g)) return null;
  return setDirection(g, g.inverted ? DOWN : UP);
}

function setDirection(g, dir) {
  g.dir = dir;
  g.inverted = dir === UP;
  g.flips++;
  g.sinceFlip = 0;
  g.lock = dir === UP ? GRAVITY.lockout : GRAVITY.recoverLock;
  if (dir === UP) g.invertedFor = 0;
  return dir;
}

/**
 * Advance the breath. Returns null, 'up' when the player flipped without a breath event, or
 * 'down' when the breath emptied and gravity snapped back by itself — the caller uses 'down'
 * to whoosh, shake and flash the vignette.
 */
export function updateGravity(g, dt) {
  if (!(dt > 0)) return null;
  g.sinceFlip += dt;
  if (g.lock > 0) g.lock = Math.max(0, g.lock - dt);

  if (g.inverted) {
    g.invertedFor += dt;
    g.breath -= dt / GRAVITY.breathSeconds;
    if (g.breath <= 0) {
      g.breath = 0;
      setDirection(g, DOWN);
      g.lock = GRAVITY.recoverLock;
      return 'down';
    }
    return null;
  }

  if (g.breath < 1) {
    g.breath = Math.min(1, g.breath + dt / GRAVITY.rechargeSeconds);
  }
  return null;
}

// ---------------------------------------------------------------- helpers for physics

/** Gravity acceleration along the current direction, px/s^2. */
export function gravityAccel(g, accel) {
  return accel * g.dir;
}

/** Terminal speed along the current direction, px/s (always positive). */
export function terminalSpeed(g, maxFall) {
  return maxFall;
}

/**
 * Which way a loose block should look for support: +1 down, -1 up. Kept as a function so the
 * rest of the game never reads `.dir` directly and a future third state would not leak.
 */
export function supportDir(g) {
  return g.dir;
}

/** Snap upright with a full breath; used when a run starts or restarts. */
export function resetGravity(g) {
  g.dir = DOWN;
  g.inverted = false;
  g.breath = 1;
  g.lock = 0;
  g.flips = 0;
  g.invertedFor = 0;
  g.sinceFlip = 0;
  return g;
}
