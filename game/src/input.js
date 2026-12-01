// Keyboard and pointer input for Void Harvest.
//
// WASD or the arrow keys steer, the mouse aims, and holding the mouse
// button or Space fires. Space / Enter also confirms (start, restart),
// P / Esc pauses. Those one-shot presses are collected into a bitmask
// and handed out exactly once, so a press that lands between two frames
// is neither lost nor counted twice. The aim point is stored in logical
// field coordinates, so aiming behaves the same at any window size.
// Keys held when the window loses focus are released on blur, because
// a keyup sent to a hidden tab never arrives.

import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

// Which physical key codes drive each direction / action.
const KEYS_UP = new Set(['ArrowUp', 'KeyW']);
const KEYS_DOWN = new Set(['ArrowDown', 'KeyS']);
const KEYS_LEFT = new Set(['ArrowLeft', 'KeyA']);
const KEYS_RIGHT = new Set(['ArrowRight', 'KeyD']);
const KEYS_CONFIRM = new Set(['Space', 'Enter']);
const KEYS_PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let firing = false;
  let queued = 0;

  // Aim in logical field coordinates; start aimed to the centre-right.
  const aim = { x: FIELD.width * 0.75, y: FIELD.height / 2 };

  // Convert a pointer event's client position into field coordinates,
  // undoing the letterboxing the renderer applies when it fits the field.
  function updateAim(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const offsetX = (rect.width - FIELD.width * scale) / 2;
    const offsetY = (rect.height - FIELD.height * scale) / 2;
    aim.x = (event.clientX - rect.left - offsetX) / scale;
    aim.y = (event.clientY - rect.top - offsetY) / scale;
  }

  function releaseAll() {
    up = false;
    down = false;
    left = false;
    right = false;
    firing = false;
  }

  window.addEventListener('keydown', (event) => {
    if (KEYS_UP.has(event.code)) {
      up = true;
    } else if (KEYS_DOWN.has(event.code)) {
      down = true;
    } else if (KEYS_LEFT.has(event.code)) {
      left = true;
    } else if (KEYS_RIGHT.has(event.code)) {
      right = true;
    } else if (KEYS_CONFIRM.has(event.code)) {
      // Ignore auto-repeat: one press, one confirm, one trigger pull.
      if (!event.repeat) {
        queued |= ACTION_CONFIRM;
        firing = true;
      }
    } else if (KEYS_PAUSE.has(event.code)) {
      if (!event.repeat) queued |= ACTION_PAUSE;
    } else {
      return;
    }
    // Stop the page from scrolling on arrows / Space while playing.
    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    if (KEYS_UP.has(event.code)) up = false;
    else if (KEYS_DOWN.has(event.code)) down = false;
    else if (KEYS_LEFT.has(event.code)) left = false;
    else if (KEYS_RIGHT.has(event.code)) right = false;
    else if (KEYS_CONFIRM.has(event.code)) firing = false;
  });

  window.addEventListener('blur', releaseAll);

  canvas.addEventListener('pointermove', updateAim);
  canvas.addEventListener('pointerdown', (event) => {
    updateAim(event);
    firing = true;
    queued |= ACTION_CONFIRM;
  });
  window.addEventListener('pointerup', () => {
    firing = false;
  });

  return {
    // Steering as {x, y} with each component -1, 0 or 1; the caller
    // normalises the diagonal.
    steer() {
      return { x: (right ? 1 : 0) - (left ? 1 : 0), y: (down ? 1 : 0) - (up ? 1 : 0) };
    },
    // The mouse aim point, in logical field coordinates.
    aimPoint() {
      return aim;
    },
    // True while the fire button or Space is held down.
    isFiring() {
      return firing;
    },
    // The one-shot presses queued since the last call, as ACTION_* flags.
    // Reading them clears the queue.
    takeActions() {
      const taken = queued;
      queued = 0;
      return taken;
    },
  };
}
