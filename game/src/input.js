// Keyboard and pointer input for a racer. Held keys give steering, throttle
// and brake; one-shot presses (start / restart, pause) are queued as bit flags
// and taken once by the loop, so a press between two frames is never lost and
// never counted twice. Mouse: hold the button to accelerate, and the pointer's
// horizontal position steers (left half = left, right half = right).

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let actions = 0;
  let pointerDown = false;
  let pointerX = 0.5;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    pointerDown = false;
  });
  target.addEventListener('pointerdown', (event) => {
    pointerDown = true;
    pointerX = event.clientX / window.innerWidth;
    actions |= ACTION_CONFIRM;
  });
  window.addEventListener('pointermove', (event) => {
    pointerX = event.clientX / window.innerWidth;
  });
  window.addEventListener('pointerup', () => {
    pointerDown = false;
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both; mouse steers when held. */
    steer() {
      const keys = (right ? 1 : 0) - (left ? 1 : 0);
      if (keys !== 0) return keys;
      if (pointerDown) return Math.max(-1, Math.min(1, (pointerX - 0.5) * 2.4));
      return 0;
    },
    /** 0..1: Up/W, or holding the mouse button. */
    throttle() {
      return up || pointerDown ? 1 : 0;
    },
    /** 0..1: Down/S. */
    brake() {
      return down ? 1 : 0;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
