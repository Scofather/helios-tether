// A thumbstick that appears where the thumb lands. No browser code, so it can be tested.
const REACH = 52; // pixels from centre to full speed
const DEAD = 7; // smaller than a thumb's wobble
const TAP_MS = 220;
const TAP_SLIP = 12;

export function createStick() {
  let id = null;
  let centre = [0, 0];
  let from = [0, 0];
  let knob = [0, 0];
  let began = 0;
  let slipped = false;

  return {
    get held() { return id !== null; },
    get id() { return id; },
    get centre() { return centre; },
    get knob() { return knob; },

    down(pointer, x, y, now) {
      id = pointer;
      centre = [x, y];
      from = [x, y];
      knob = [0, 0];
      began = now;
      slipped = false;
    },

    move(x, y) {
      let [dx, dy] = [x - centre[0], y - centre[1]];
      const d = Math.hypot(dx, dy);
      if (Math.hypot(x - from[0], y - from[1]) > TAP_SLIP) slipped = true;
      if (d > REACH) {
        // The centre trails a thumb that strays, so turning back always answers at once
        centre = [x - (dx / d) * REACH, y - (dy / d) * REACH];
        [dx, dy] = [(dx / d) * REACH, (dy / d) * REACH];
      }
      knob = [dx, dy];
    },

    /** Returns true if this touch was a tap rather than a steer. */
    up(now) {
      const tap = id !== null && !slipped && now - began < TAP_MS;
      id = null;
      knob = [0, 0];
      return tap;
    },

    /** Direction and strength, each from -1 to 1. Gentle near the middle, full at the rim. */
    get vector() {
      const d = Math.hypot(...knob);
      if (id === null || d < DEAD) return [0, 0];
      const force = Math.min(1, (d - DEAD) / (REACH - DEAD)) ** 0.8;
      return [(knob[0] / d) * force, (knob[1] / d) * force];
    },
  };
}
