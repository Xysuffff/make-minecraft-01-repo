// HOLLOWFALL — every number, colour and block rule in one place.
// Pure data: no imports, no drawing, no generation. Change the feel of the game here.

export const TITLE = 'HOLLOWFALL';
export const DEFAULT_SEED = 1;

// ---------------------------------------------------------------- framing

export const VIEW_W = 480;
export const VIEW_H = 270;
export const TILE = 8;

export const STEP = 1 / 60; // fixed simulation step, seconds
export const MAX_STEPS = 5; // per frame, so a background tab cannot spiral

// ---------------------------------------------------------------- the island

export const WORLD_W = 112; // tiles
export const WORLD_H = 96; // tiles
export const ISLAND_MARGIN = 20; // tiles of open sky at each end
export const ISLAND_BASE_Y = 41; // tiles from the top of the world
export const SKY_CEIL = 5; // tiles: above this the sky band is empty
export const SKY_FLOOR = WORLD_H - 5; // tiles: below this there is no floor

export const CAMERA = {
  lookAhead: 16, // pixels in the direction of travel
  smooth: 8, // 1/s exponential follow
  marginX: 36, // keep the player this far inside the view
  marginY: 26,
};

// ---------------------------------------------------------------- blocks

export const AIR = 0;
export const TURF = 1;
export const SOIL = 2;
export const STONE = 3;
export const SAND = 4;
export const WATER = 5;
export const LANTERN = 6;
export const PLANK = 7;

export const BLOCK_COUNT = 8;

// Indexed by block id. `solid` blocks stop the player; `loose` blocks obey gravity.
// `colors` are the three dither tones render.js picks between per cell.
export const BLOCKS = [
  { id: AIR, name: 'air', solid: false, loose: false, light: 0, colors: [] },
  { id: TURF, name: 'turf', solid: true, loose: false, light: 0, top: '#b2dc93', colors: ['#8ec07a', '#7cab67', '#9ecb85'] },
  { id: SOIL, name: 'soil', solid: true, loose: false, light: 0, colors: ['#7a5745', '#6a4939', '#8a6450'] },
  { id: STONE, name: 'stone', solid: true, loose: false, light: 0, colors: ['#6f6478', '#5d5368', '#837a8c'] },
  { id: SAND, name: 'sand', solid: true, loose: true, light: 0, colors: ['#dcc294', '#c9ab7c', '#efdcb4'] },
  { id: WATER, name: 'water', solid: false, loose: true, light: 0, colors: ['#5f8fb8', '#4d7ba3', '#7aa7c9'] },
  { id: LANTERN, name: 'lantern', solid: true, loose: false, light: 1, colors: ['#ffc07a', '#ffe0ad', '#e88f4e'] },
  { id: PLANK, name: 'plank', solid: true, loose: false, light: 0, colors: ['#b98a55', '#a3743f', '#cda06a'] },
];

// Left to right on the hotbar; lanterns live on their own counter.
export const HOTBAR = [SAND, STONE, PLANK];
export const HOTBAR_NAMES = ['SAND', 'STONE', 'PLANK'];
export const START_COUNTS = [0, 0, 0];
export const START_LANTERNS = 0;
export const PICKUP_PER_BREAK = 1;

export const LANTERN_MAX = 12;

// ---------------------------------------------------------------- beacons

export const BEACON_TOTAL = 6;
export const SOCKETS_TOP = 3;
export const SOCKETS_BOTTOM = 3;
export const SCORE_PER_BEACON = 250;
export const SCORE_PER_SECOND = 4;

// ---------------------------------------------------------------- the hollow

export const HOLLOW = {
  startGap: 1.5, // tiles of sky the void starts outside the island
  baseSpeed: 0.34, // tiles/s per side at t = 0
  accel: 0.009, // added tiles/s for every second played
  maxSpeed: 2.4,
  pushBack: 1.4, // tiles each side retreats when a beacon lights
  shake: 0.55,
};

// Loose blocks take a step this often (not every physics tick).
export const LOOSE_TICK = 0.09;
export const WATER_SPREAD = 1; // loose ticks between sideways spreads (one cell per tick)

// ---------------------------------------------------------------- gravity

export const GRAVITY = {
  breathSeconds: 6, // full breath lasts this long inverted
  rechargeSeconds: 3.2, // and refills this fast while upright
  minBreath: 0.15, // cannot flip with less left than this
  lockout: 0.12, // seconds after a flip before another is accepted
  recoverLock: 0.25, // the snap-back leaves a small pause
  snapVignette: 0.5, // seconds the edge vignette lingers
};

export const PLAYER = {
  w: 6,
  h: 12,
  speed: 46, // px/s
  accel: 420,
  friction: 340,
  jump: 104, // px/s
  gravity: 340, // px/s^2, applied along gravity.dir
  maxFall: 280,
  coyote: 0.08,
  jumpBuffer: 0.1,
  placeReach: 3, // tiles
  digReach: 3.5,
  coat: '#ee5a41',
  coatDark: '#a8382e',
  skin: '#f2d0a9',
  hat: '#3d2b47',
  lamp: '#ffd79a',
};

// ---------------------------------------------------------------- look

export const PALETTE = {
  sky: ['#a7c6e8', '#aac5e9', '#b6c8ec', '#c9cdec', '#e0d2ea', '#f1d9e2', '#fae3d8', '#fdeede', '#fff7e9'],
  dusk: '#fdeedd',
  night: '#2a3a58',
  hollow: '#141a26',
  hollowEdge: '#22414b',
  hollowGlow: '#3fb9b3',
  cloudFar: '#bbbadb',
  cloudNear: '#d9c4dc',
  cloudLit: '#ffe6d2',
  islandFar: '#8b89b0',
  islandNear: '#75729b',
  mote: '#ffe9c9',
  lanternLight: '#ffcf8a',
  grassLit: '#d8f0a8',
  waterTop: '#a6cade',
  dawn: ['#f7c99a', '#f2a184', '#d97c86', '#8f5b83', '#4f3a6b'],
  text: '#ffe7c9',
  textDim: '#b9a4b0',
  danger: '#ff8a7a',
  ok: '#9be0c4',
  hudBg: 'rgba(16, 12, 26, 0.62)',
};

export const FONT = {
  small: 6,
  base: 8,
  big: 16,
  huge: 28,
};
