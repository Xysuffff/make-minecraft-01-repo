// HOLLOWFALL — deterministic randomness: one xorshift32 generator, positional hashes and
// smooth one-dimensional noise. Game logic never calls Math.random: the same seed always
// grows the same island and the same hollow always eats it the same way.

// ---------------------------------------------------------------- seeds

/** Coerce anything seed-shaped into a non-zero uint32. */
export function normalizeSeed(value) {
  let n = Number(value);
  if (!Number.isFinite(n)) n = 1;
  n = Math.floor(Math.abs(n)) >>> 0;
  return n === 0 ? 1 : n;
}

/** Read `?seed=` from a query string, or `fallback` when it is absent or not a number. */
export function parseSeed(search, fallback = 1) {
  const text = String(search ?? '');
  const query = text.startsWith('?') ? text.slice(1) : text;
  for (const part of query.split('&')) {
    if (part === '') continue;
    const eq = part.indexOf('=');
    const key = eq < 0 ? part : part.slice(0, eq);
    if (key !== 'seed') continue;
    const raw = eq < 0 ? '' : decodeURIComponent(part.slice(eq + 1));
    const value = Number(raw);
    return Number.isFinite(value) && raw.trim() !== '' ? normalizeSeed(value) : normalizeSeed(fallback);
  }
  return normalizeSeed(fallback);
}

// ---------------------------------------------------------------- generator

/**
 * A small xorshift32 PRNG. Every call advances one uint32 of state, so a generator is
 * deterministic from its seed and independent of the rest of the game.
 */
export function makeRng(seed) {
  let state = normalizeSeed(seed);

  const next = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
  const int = (n) => Math.floor(next() * (n > 0 ? n : 1));
  const range = (a, b) => a + next() * (b - a);
  const irange = (a, b) => a + Math.floor(next() * (b - a + 1));
  const chance = (p) => next() < p;
  const pick = (list) => list[Math.floor(next() * list.length)];
  const shuffle = (list) => {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  };

  return {
    get seed() {
      return seed;
    },
    get state() {
      return state;
    },
    next,
    int,
    range,
    irange,
    chance,
    pick,
    shuffle,
  };
}

// ---------------------------------------------------------------- position hashes

/** A stable uint32 for an (x, y) cell under a seed. Used for per-cell texture dithering. */
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

/** hash2 squeezed into [0, 1). */
export function hashUnit(x, y, seed = 0) {
  return hash2(x, y, seed) / 4294967296;
}

/** hash2 squeezed into [0, 1) with a third coordinate: for time-stable flicker and scatter. */
export function hash3(x, y, z, seed = 0) {
  return hashUnit(x + Math.imul(z | 0, 198491317), y, seed);
}

/** A stable uint32 for an integer index (column, tick, particle id). */
export function hash1(i, seed = 0) {
  return hash2(i | 0, 0x9e37, seed);
}

export function hashUnit1(i, seed = 0) {
  return hash1(i, seed) / 4294967296;
}

// ---------------------------------------------------------------- noise

/** Smooth value noise in one dimension: noise1(0) and noise1(1) are unrelated, noise1(0.5) blends. */
export function noise1(x, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const a = hashUnit1(i, seed);
  const b = hashUnit1(i + 1, seed);
  const t = f * f * (3 - 2 * f);
  return a + (b - a) * t;
}

/** Smooth value noise in two dimensions, for cloud bands and rock mottling. */
export function noise2(x, y, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const tx = fx * fx * (3 - 2 * fx);
  const ty = fy * fy * (3 - 2 * fy);
  const a = hashUnit(ix, iy, seed);
  const b = hashUnit(ix + 1, iy, seed);
  const c = hashUnit(ix, iy + 1, seed);
  const d = hashUnit(ix + 1, iy + 1, seed);
  const top = a + (b - a) * tx;
  const bottom = c + (d - c) * tx;
  return top + (bottom - top) * ty;
}

/** Fractal noise: three octaves is plenty for an 8-pixel tile. */
export function fbm1(x, seed = 0, octaves = 3) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    value += noise1(x * freq, seed + o * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return value / norm;
}

/** A shuffled integer range, deterministic under a seed: handy for socket placement and bursts. */
export function permute(count, seed) {
  const rng = makeRng(seed);
  const list = new Array(count);
  for (let i = 0; i < count; i++) list[i] = i;
  return rng.shuffle(list);
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
