// HOLLOWFALL — the interface: beacons, breath, threat, hotbar, and the title/end screens.
//
// Every letter here is drawn from a hand-built 5x7 bitmap font, so the type stays crisp at any
// integer scale and no font file ever loads. The HUD is deliberately quiet: three corners of
// information, one bar of tools, and the island in between.

import {
  VIEW_W,
  VIEW_H,
  PALETTE,
  FONT,
  BEACON_TOTAL,
  BLOCKS,
  HOTBAR,
  HOTBAR_NAMES,
  LANTERN,
} from './config.js';

// ---------------------------------------------------------------- bitmap type

const RAW = {
  A: '01110 10001 10001 11111 10001 10001 10001',
  B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110',
  D: '11100 10010 10001 10001 10001 10010 11100',
  E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111',
  H: '10001 10001 10001 11111 10001 10001 10001',
  I: '11111 00100 00100 00100 00100 00100 11111',
  J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001',
  L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001',
  N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101',
  R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110',
  T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010',
  X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100',
  Z: '11111 00001 00010 00100 01000 10000 11111',
  '0': '01110 10001 10011 10101 11001 10001 01110',
  '1': '00100 01100 00100 00100 00100 00100 01110',
  '2': '01110 10001 00001 00010 00100 01000 11111',
  '3': '11111 00010 00100 00010 00001 10001 01110',
  '4': '00010 00110 01010 10010 11111 00010 00010',
  '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110',
  '7': '11111 00001 00010 00100 01000 01000 01000',
  '8': '01110 10001 10001 01110 10001 10001 01110',
  '9': '01110 10001 10001 01111 00001 00010 01100',
  ' ': '00000 00000 00000 00000 00000 00000 00000',
  '.': '00000 00000 00000 00000 00000 00110 00110',
  ',': '00000 00000 00000 00000 00110 00110 00100',
  ':': '00000 00110 00110 00000 00110 00110 00000',
  ';': '00000 00110 00110 00000 00110 00110 00100',
  '!': '00100 00100 00100 00100 00100 00000 00100',
  '?': '01110 10001 00001 00010 00100 00000 00100',
  "'": '00100 00100 00000 00000 00000 00000 00000',
  '-': '00000 00000 00000 11111 00000 00000 00000',
  '+': '00000 00100 00100 11111 00100 00100 00000',
  '/': '00001 00010 00010 00100 01000 01000 10000',
  '\\': '10000 01000 01000 00100 00010 00010 00001',
  '(': '00010 00100 01000 01000 01000 00100 00010',
  ')': '01000 00100 00010 00010 00010 00100 01000',
  '[': '00110 00100 00100 00100 00100 00100 00110',
  ']': '01100 00100 00100 00100 00100 00100 01100',
  '<': '00010 00100 01000 10000 01000 00100 00010',
  '>': '01000 00100 00010 00001 00010 00100 01000',
  '=': '00000 00000 11111 00000 11111 00000 00000',
  '*': '00000 10101 01110 11111 01110 10101 00000',
  '%': '11001 11010 00010 00100 01000 01011 10011',
  '_': '00000 00000 00000 00000 00000 00000 11111',
  '#': '01010 01010 11111 01010 11111 01010 01010',
};

const GLYPHS = {};
for (const [key, value] of Object.entries(RAW)) GLYPHS[key] = value.split(' ');

const ADVANCE = 6; // 5px glyph + 1px gap, multiplied by scale

export function textWidth(text, scale = 1) {
  const n = String(text).length;
  return n === 0 ? 0 : (n * ADVANCE - 1) * scale;
}

/**
 * Draw pixel text. `align` may be 'left', 'center' or 'right'; `tracking` adds pixels between
 * glyphs for the title. Unknown characters fall back to a blank so nothing crashes.
 */
export function drawText(g, text, x, y, options = {}) {
  const scale = options.scale ?? 1;
  const color = options.color ?? PALETTE.text;
  const align = options.align ?? 'left';
  const tracking = options.tracking ?? 0;
  const shadow = options.shadow ?? null;
  const upper = String(text).toUpperCase();
  const width = textWidth(upper, scale) + tracking * scale * Math.max(0, upper.length - 1);
  let startX = x;
  if (align === 'center') startX = x - width / 2;
  else if (align === 'right') startX = x - width;

  const draw = (offsetX, offsetY, fill) => {
    g.fillStyle = fill;
    let cursor = Math.round(startX + offsetX);
    const top = Math.round(y + offsetY);
    for (const ch of upper) {
      const glyph = GLYPHS[ch] ?? GLYPHS[' '];
      for (let row = 0; row < 7; row++) {
        const line = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (line[col] !== '1') continue;
          g.fillRect(cursor + col * scale, top + row * scale, scale, scale);
        }
      }
      cursor += (ADVANCE + tracking) * scale;
    }
  };

  if (shadow) draw(scale, scale, shadow);
  draw(0, 0, color);
  return width;
}

// ---------------------------------------------------------------- little widgets

function drawLamp(g, x, y, lit, time, index) {
  g.fillStyle = lit ? '#4a2f3a' : '#2b2233';
  g.fillRect(x, y, 7, 1);
  g.fillRect(x, y + 8, 7, 1);
  g.fillRect(x, y, 1, 9);
  g.fillRect(x + 6, y, 1, 9);
  if (lit) {
    const flicker = 0.82 + Math.sin(time * 6 + index) * 0.18;
    g.globalAlpha = flicker;
    g.fillStyle = '#ffe0ad';
    g.fillRect(x + 2, y + 2, 3, 5);
    g.fillStyle = '#fff6dd';
    g.fillRect(x + 3, y + 3, 1, 2);
    g.globalAlpha = 1;
  } else {
    g.fillStyle = '#1a1622';
    g.fillRect(x + 2, y + 2, 3, 5);
    g.fillStyle = '#453a52';
    g.fillRect(x + 2, y + 2, 3, 1);
  }
}

function drawArrow(g, cx, cy, up, color) {
  g.fillStyle = color;
  if (up) {
    g.fillRect(cx - 3, cy + 1, 7, 1);
    g.fillRect(cx - 2, cy, 5, 1);
    g.fillRect(cx - 1, cy - 1, 3, 1);
    g.fillRect(cx, cy - 2, 1, 1);
  } else {
    g.fillRect(cx - 3, cy - 1, 7, 1);
    g.fillRect(cx - 2, cy, 5, 1);
    g.fillRect(cx - 1, cy + 1, 3, 1);
    g.fillRect(cx, cy + 2, 1, 1);
  }
}

function drawSpeaker(g, x, y, muted) {
  g.fillStyle = PALETTE.textDim;
  g.fillRect(x, y + 2, 2, 3);
  g.fillRect(x + 2, y + 1, 1, 5);
  g.fillRect(x + 3, y, 1, 7);
  if (muted) {
    g.fillStyle = PALETTE.danger;
    g.fillRect(x + 5, y + 1, 1, 1);
    g.fillRect(x + 6, y + 2, 1, 1);
    g.fillRect(x + 7, y + 3, 1, 1);
    g.fillRect(x + 6, y + 4, 1, 1);
    g.fillRect(x + 5, y + 5, 1, 1);
  } else {
    g.fillStyle = PALETTE.textDim;
    g.fillRect(x + 5, y + 2, 1, 3);
    g.fillRect(x + 6, y + 1, 1, 5);
  }
}

function drawBlockIcon(g, id, x, y, size) {
  const colors = BLOCKS[id].colors;
  g.fillStyle = colors[1];
  g.fillRect(x, y, size, size);
  g.fillStyle = colors[0];
  g.fillRect(x, y, size - 1, size - 2);
  g.fillStyle = colors[2];
  g.fillRect(x + 1, y + 1, Math.max(1, size - 4), 1);
  g.fillRect(x + 2, y + Math.floor(size / 2), 1, 1);
  g.fillStyle = 'rgba(20, 14, 28, 0.45)';
  g.fillRect(x, y + size - 1, size, 1);
  g.fillRect(x + size - 1, y, 1, size);
}

// ---------------------------------------------------------------- HUD

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function drawHud(g, game) {
  const world = game.world;
  const player = game.player;
  const gravity = game.gravity;
  const time = game.time;

  // --- beacons, top left
  drawText(g, 'BEACONS', 8, 6, { color: PALETTE.textDim, shadow: 'rgba(0,0,0,0.6)' });
  const lit = world.beacons;
  for (let i = 0; i < BEACON_TOTAL; i++) {
    drawLamp(g, 8 + i * 10, 15, i < lit, time, i);
  }
  drawText(g, `${lit}/6`, 8 + BEACON_TOTAL * 10 + 3, 16, {
    color: lit === BEACON_TOTAL ? PALETTE.ok : PALETTE.text,
    shadow: 'rgba(0,0,0,0.6)',
  });

  // --- breath + gravity arrow, top centre
  const barX = 197;
  const barY = 8;
  const barW = 86;
  const barH = 5;
  const breath = gravity.breath;
  g.fillStyle = 'rgba(14, 10, 22, 0.7)';
  g.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
  g.strokeStyle = 'rgba(255, 231, 201, 0.35)';
  g.lineWidth = 1;
  g.strokeRect(barX - 0.5, barY - 0.5, barW, barH);
  const fillW = Math.round(barW * Math.max(0, Math.min(1, breath)));
  if (fillW > 0) {
    const low = breath < 0.28;
    const pulse = low ? 0.72 + Math.sin(time * 12) * 0.28 : 1;
    g.fillStyle = low ? `rgba(255, 120, 104, ${pulse})` : '#9be0c4';
    g.fillRect(barX, barY, fillW, barH);
    g.fillStyle = 'rgba(255, 255, 255, 0.28)';
    g.fillRect(barX, barY, fillW, 1);
    for (let tick = 1; tick < 4; tick++) {
      g.fillStyle = 'rgba(14, 10, 22, 0.28)';
      g.fillRect(barX + Math.round((barW * tick) / 4), barY, 1, barH);
    }
  }
  drawArrow(g, barX + barW + 9, barY + 2, gravity.inverted, gravity.inverted ? '#ffb178' : PALETTE.ok);
  drawText(g, gravity.inverted ? 'UPRIGHT IN ' + Math.ceil((breath * 6) * 10) / 10 + 'S' : 'BREATH', 240, 15, {
    align: 'center',
    color: gravity.inverted ? '#ffcd9e' : PALETTE.textDim,
  });

  // --- hollow threat + time, top right
  drawText(g, 'HOLLOW', VIEW_W - 8, 6, { align: 'right', color: PALETTE.textDim, shadow: 'rgba(0,0,0,0.6)' });
  const meterW = 56;
  const meterX = VIEW_W - 8 - meterW;
  const meterY = 15;
  g.fillStyle = 'rgba(14, 10, 22, 0.7)';
  g.fillRect(meterX - 1, meterY - 1, meterW + 2, 5);
  g.strokeStyle = 'rgba(255, 231, 201, 0.25)';
  g.strokeRect(meterX - 0.5, meterY - 0.5, meterW, 4);
  const progress = Math.max(0, Math.min(1, world.hollow.progress));
  const half = meterW / 2;
  const danger = progress > 0.66;
  g.fillStyle = danger ? PALETTE.danger : PALETTE.hollowGlow;
  g.fillRect(meterX, meterY, Math.round(half * progress), 3);
  g.fillRect(meterX + meterW - Math.round(half * progress), meterY, Math.round(half * progress), 3);
  drawText(g, 'TIME ' + formatTime(game.time), VIEW_W - 8, 23, { align: 'right', color: PALETTE.text });

  // --- hotbar, bottom centre
  const slot = 20;
  const gap = 3;
  const totalW = slot * 4 + gap * 3 + 8;
  const startX = Math.round((VIEW_W - totalW) / 2);
  const rowY = 234;
  let x = startX;
  for (let i = 0; i < 3; i++) {
    drawSlot(g, x, rowY, slot, i === player.selected, HOTBAR[i], player.counts[i], String(i + 1), time);
    x += slot + gap;
  }
  x += 5;
  drawSlot(g, x, rowY, slot, player.selected === 3, LANTERN, player.lanterns, '4', time);
  drawText(g, 'LANTERN', x + slot / 2, rowY + slot + 2, { align: 'center', color: PALETTE.textDim });

  drawText(g, 'WASD MOVE   SPACE FLIP   LMB DIG   RMB PLACE   1-4 SELECT   M MUTE', 240, 260, {
    align: 'center',
    color: PALETTE.textDim,
    shadow: 'rgba(0,0,0,0.7)',
  });

  // --- mute icon, bottom right
  drawSpeaker(g, VIEW_W - 19, 6, game.muted);

  // --- a toast for events worth naming
  if (game.toast && game.toast.life > 0) {
    const a = Math.min(1, game.toast.life * 2.4);
    g.globalAlpha = a;
    const width = textWidth(game.toast.text, 1) + 12;
    g.fillStyle = 'rgba(14, 10, 22, 0.72)';
    g.fillRect(240 - width / 2, 206, width, 13);
    g.fillStyle = game.toast.color ?? PALETTE.text;
    g.fillRect(240 - width / 2, 206, width, 1);
    drawText(g, game.toast.text, 240, 209, { align: 'center', color: game.toast.color ?? PALETTE.text });
    g.globalAlpha = 1;
  }
}

function drawSlot(g, x, y, size, selected, id, count, key, time) {
  g.fillStyle = selected ? 'rgba(46, 32, 52, 0.92)' : 'rgba(16, 12, 26, 0.72)';
  g.fillRect(x, y, size, size);
  g.fillStyle = selected ? PALETTE.text : 'rgba(255, 231, 201, 0.22)';
  g.fillRect(x, y, size, 1);
  g.fillRect(x, y + size - 1, size, 1);
  g.fillRect(x, y, 1, size);
  g.fillRect(x + size - 1, y, 1, size);

  if (count <= 0) {
    g.globalAlpha = 0.3;
  }
  if (id === LANTERN) {
    g.fillStyle = '#3a2a33';
    g.fillRect(x + 6, y + 5, 8, 8);
    g.fillStyle = '#ffe0ad';
    g.fillRect(x + 8, y + 7, 4, 5);
    g.fillStyle = '#fff6dd';
    g.fillRect(x + 9, y + 8, 1, 2);
  } else {
    drawBlockIcon(g, id, x + 5, y + 5, 10);
  }
  g.globalAlpha = 1;

  drawText(g, key, x + 2, y + 2, { color: selected ? PALETTE.text : PALETTE.textDim });
  if (count > 0) {
    drawText(g, String(count), x + size - 2, y + size - 9, {
      align: 'right',
      color: PALETTE.text,
      shadow: 'rgba(0,0,0,0.8)',
    });
  }
  if (selected) {
    g.fillStyle = PALETTE.lanternLight;
    g.fillRect(x + size / 2 - 2, y - 4, 4, 1);
    g.fillRect(x + size / 2 - 3, y - 3, 6, 1);
  }
}

// ---------------------------------------------------------------- title screen

export function drawTitle(g, game) {
  const time = game.time;
  g.fillStyle = 'rgba(10, 8, 18, 0.52)';
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  const grad = g.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, 'rgba(10, 8, 18, 0.62)');
  grad.addColorStop(0.55, 'rgba(10, 8, 18, 0.10)');
  grad.addColorStop(1, 'rgba(10, 8, 18, 0.70)');
  g.fillStyle = grad;
  g.fillRect(0, 0, VIEW_W, VIEW_H);

  drawText(g, 'HOLLOWFALL', 240, 44, {
    scale: 4,
    align: 'center',
    color: '#ffe7c9',
    shadow: '#6a3a4c',
    tracking: 1,
  });
  drawText(g, 'A GRAVITY SWITCH ISLAND', 240, 76, { align: 'center', color: '#ffc39e', tracking: 1 });
  g.fillStyle = 'rgba(255, 231, 201, 0.32)';
  g.fillRect(150, 90, 56, 1);
  g.fillRect(274, 90, 56, 1);
  g.fillStyle = PALETTE.lanternLight;
  g.fillRect(238, 88, 4, 4);
  g.fillStyle = '#ffe0ad';
  g.fillRect(239, 89, 2, 2);

  drawText(g, 'SIX BEACONS. ONE ISLAND. NO FLOOR.', 240, 10, { align: 'center', color: PALETTE.textDim });

  const blink = 0.55 + Math.sin(time * 3.4) * 0.45;
  g.globalAlpha = blink;
  drawText(g, 'CLICK TO BEGIN', 240, 132, { scale: 2, align: 'center', color: '#ffe7c9', shadow: '#5c2f3f' });
  g.globalAlpha = 1;

  drawText(g, 'WASD / ARROWS  MOVE      SPACE  FLIP GRAVITY', 240, 168, {
    align: 'center',
    color: PALETTE.text,
  });
  drawText(g, 'LMB  DIG      RMB  PLACE      M  MUTE', 240, 180, { align: 'center', color: PALETTE.text });
  drawText(g, 'LIGHT LANTERNS IN THE SIX SOCKETS BEFORE THE HOLLOW CLOSES', 240, 198, {
    align: 'center',
    color: PALETTE.textDim,
  });
  drawText(g, 'YOUR BREATH LASTS SIX SECONDS UPSIDE DOWN', 240, 210, {
    align: 'center',
    color: PALETTE.textDim,
  });

  drawText(g, `SEED ${game.seed}`, 240, 250, { align: 'center', color: '#8f7f96' });
  drawSpeaker(g, VIEW_W - 19, 6, game.muted);
}

// ---------------------------------------------------------------- end screens

export function drawEnd(g, game) {
  const win = game.status === 'dawn';
  const alpha = game.endAlpha ?? 0;
  g.fillStyle = win ? `rgba(58, 32, 30, ${0.55 * alpha})` : `rgba(8, 7, 14, ${0.68 * alpha})`;
  g.fillRect(0, 0, VIEW_W, VIEW_H);

  const panelW = 268;
  const panelH = 124;
  const px = (VIEW_W - panelW) / 2;
  const py = 74;
  g.globalAlpha = alpha;
  g.fillStyle = win ? 'rgba(46, 28, 34, 0.9)' : 'rgba(18, 12, 24, 0.92)';
  g.fillRect(px, py, panelW, panelH);
  g.fillStyle = win ? '#f5c99a' : PALETTE.danger;
  g.fillRect(px, py, panelW, 1);
  g.fillRect(px, py + panelH - 1, panelW, 1);
  g.fillStyle = 'rgba(255, 231, 201, 0.18)';
  g.fillRect(px, py, 1, panelH);
  g.fillRect(px + panelW - 1, py, 1, panelH);

  if (win) {
    drawText(g, 'DAWN', 240, py + 12, {
      scale: 3,
      align: 'center',
      color: '#ffe7c9',
      shadow: '#8a4a4a',
      tracking: 1,
    });
    drawText(g, 'ALL SIX BEACONS BURN', 240, py + 42, { align: 'center', color: '#ffc9a0' });
    drawText(g, 'THE ISLAND HOLDS ITS LIGHT', 240, py + 54, { align: 'center', color: PALETTE.textDim });
  } else {
    drawText(g, 'SNUFFED', 240, py + 12, {
      scale: 3,
      align: 'center',
      color: '#ff9a86',
      shadow: '#421c28',
      tracking: 1,
    });
    drawText(g, game.failReason ?? 'THE DARK GOT YOU', 240, py + 42, { align: 'center', color: PALETTE.text });
    drawText(g, 'THE HOLLOW KEEPS WHAT IT TAKES', 240, py + 54, {
      align: 'center',
      color: PALETTE.textDim,
    });
  }

  drawText(g, `SCORE  ${String(Math.floor(game.score)).padStart(5, '0')}`, 156, py + 72, {
    color: PALETTE.text,
  });
  drawText(g, `TIME  ${formatTime(game.time)}`, 324, py + 72, { align: 'right', color: PALETTE.text });
  drawText(g, `BEACONS  ${game.world.beacons}/6`, 156, py + 86, { color: PALETTE.textDim });
  drawText(g, `FLIPS  ${game.gravity.flips}`, 324, py + 86, { align: 'right', color: PALETTE.textDim });

  const blink = 0.6 + Math.sin(game.time * 4) * 0.4;
  g.globalAlpha = alpha * blink;
  drawText(g, 'PRESS R TO REBUILD', 240, py + panelH - 20, {
    align: 'center',
    color: win ? '#ffe7c9' : '#ffc0ae',
  });
  g.globalAlpha = 1;
}

export { FONT, HOTBAR_NAMES };
