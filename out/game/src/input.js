// HOLLOWFALL — keyboard and mouse translated into small intents.
//
// Nothing in here knows what a beacon or a block is. Raw events are collected, edge-triggered
// actions are remembered for exactly one poll, and `frozen` makes the whole surface inert so
// the screenshot scenes can be staged without a stray click moving the player.

import { VIEW_W, VIEW_H } from './config.js';

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD']);
const JUMP_KEYS = new Set(['ArrowUp', 'KeyW', 'KeyZ']);

export function createInput(canvas) {
  const held = { left: false, right: false, jump: false, dig: false, place: false };
  const edges = {
    jump: false,
    flip: false,
    restart: false,
    mute: false,
    start: false,
    slot: -1,
  };
  const pointer = { x: VIEW_W / 2, y: VIEW_H / 2, inside: false, down: false };
  let frozen = false;

  function mapPointer(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    pointer.y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    pointer.inside =
      pointer.x >= 0 && pointer.y >= 0 && pointer.x < VIEW_W && pointer.y < VIEW_H;
  }

  function releaseAll() {
    held.left = false;
    held.right = false;
    held.jump = false;
    held.dig = false;
    held.place = false;
    pointer.down = false;
  }

  function onKeyDown(event) {
    if (frozen) return;
    const code = event.code;
    if (code === 'Space' || code.startsWith('Arrow') || code === 'Tab') event.preventDefault();

    if (LEFT_KEYS.has(code)) held.left = true;
    else if (RIGHT_KEYS.has(code)) held.right = true;

    if (JUMP_KEYS.has(code)) {
      held.jump = true;
      if (!event.repeat) edges.jump = true;
    }

    if (event.repeat) return;
    if (code === 'Space') edges.flip = true;
    else if (code === 'KeyR') edges.restart = true;
    else if (code === 'KeyM') edges.mute = true;
    else if (code === 'Enter') edges.start = true;
    else if (code === 'Digit1') edges.slot = 0;
    else if (code === 'Digit2') edges.slot = 1;
    else if (code === 'Digit3') edges.slot = 2;
    else if (code === 'Digit4' || code === 'KeyL') edges.slot = 3;
  }

  function onKeyUp(event) {
    const code = event.code;
    if (LEFT_KEYS.has(code)) held.left = false;
    if (RIGHT_KEYS.has(code)) held.right = false;
    if (JUMP_KEYS.has(code)) held.jump = false;
  }

  function onPointerDown(event) {
    if (frozen) return;
    mapPointer(event);
    pointer.inside = true;
    if (event.button === 2) {
      held.place = true;
      edges.place = true;
      edges.start = true;
    } else {
      held.dig = true;
      edges.dig = true;
      pointer.down = true;
      edges.start = true;
    }
    if (event.pointerId !== undefined && canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // A synthetic event from a test harness may not own the pointer; that is fine.
      }
    }
  }

  function onPointerUp(event) {
    if (event.button === 2) held.place = false;
    else {
      held.dig = false;
      pointer.down = false;
    }
  }

  function onPointerMove(event) {
    mapPointer(event);
  }

  function onPointerEnter(event) {
    mapPointer(event);
    pointer.inside = true;
  }

  function onPointerLeave() {
    pointer.inside = false;
    held.dig = false;
    held.place = false;
    pointer.down = false;
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onPointerCancel() {
    releaseAll();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerenter', onPointerEnter);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerout', onPointerLeave);
  canvas.addEventListener('contextmenu', onContextMenu);

  return {
    get frozen() {
      return frozen;
    },
    setFrozen(value) {
      frozen = !!value;
      if (frozen) releaseAll();
    },
    /** Take this frame's intent; one-shot edges are cleared so they never double-fire. */
    poll() {
      const intent = {
        left: frozen ? false : held.left,
        right: frozen ? false : held.right,
        jump: !frozen && edges.jump,
        jumpHeld: !frozen && held.jump,
        dig: !frozen && held.dig,
        digPressed: !frozen && edges.dig,
        place: !frozen && held.place,
        placePressed: !frozen && edges.place,
        flip: !frozen && edges.flip,
        restart: !frozen && edges.restart,
        mute: !frozen && edges.mute,
        start: !frozen && edges.start,
        slot: frozen ? -1 : edges.slot,
        pointerX: pointer.x,
        pointerY: pointer.y,
        pointerInside: !frozen && pointer.inside,
      };
      edges.jump = false;
      edges.flip = false;
      edges.restart = false;
      edges.mute = false;
      edges.start = false;
      edges.slot = -1;
      edges.dig = false;
      edges.place = false;
      return intent;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerenter', onPointerEnter);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerout', onPointerLeave);
      canvas.removeEventListener('contextmenu', onContextMenu);
    },
  };
}
