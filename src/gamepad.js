// Standard-mapping gamepad -> game input. Pure, so it can be tested without a controller.
const PAD_BUTTONS = {
  confirm: 0, // A / Cross
  back: 1, // B / Circle
  vent: 2, // X / Square
  ventAlt: 3, // Y / Triangle
  dash: 4, // LB
  anchor: 5, // RB
  dashAlt: 6, // LT
  fire: 7, // RT
  pause: 9, // Start
  up: 12,
  down: 13,
  left: 14,
  right: 15,
};

function deadzone(x = 0, y = 0, inner = 0.2) {
  const len = Math.hypot(x, y);
  if (len < inner) return { x: 0, y: 0 };
  const scaled = Math.min(1, (len - inner) / (1 - inner));
  return { x: (x / len) * scaled, y: (y / len) * scaled };
}

/**
 * @param pad A Gamepad (or anything with `axes` and `buttons`)
 * @param held The `held` value returned last frame, so presses fire once per push
 */
export function readGamepad(pad, held = {}) {
  const down = (name) => Boolean(pad.buttons[PAD_BUTTONS[name]]?.pressed);
  const move = deadzone(pad.axes[0], pad.axes[1]);
  const aim = deadzone(pad.axes[2], pad.axes[3], 0.3);
  const stickNav = (a) => (a > 0.6 ? 1 : a < -0.6 ? -1 : 0);

  const next = {
    confirm: down('confirm'),
    back: down('back'),
    dash: down('dash') || down('dashAlt') || down('confirm'),
    anchor: down('anchor'),
    vent: down('vent') || down('ventAlt'),
    pause: down('pause'),
    navNext: down('right') || down('down') || stickNav(move.x) > 0 || stickNav(move.y) > 0,
    navPrev: down('left') || down('up') || stickNav(move.x) < 0 || stickNav(move.y) < 0,
  };
  const pressed = {};
  for (const key of Object.keys(next)) pressed[key] = next[key] && !held[key];

  const aiming = aim.x !== 0 || aim.y !== 0;
  return {
    moveX: move.x,
    moveY: move.y,
    aimX: aim.x,
    aimY: aim.y,
    aiming,
    // Twin-stick convention: pushing the aim stick also fires
    fire: down('fire') || aiming,
    pressed,
    held: next,
    active: aiming || move.x !== 0 || move.y !== 0 || Object.values(next).some(Boolean) || down('fire'),
  };
}
