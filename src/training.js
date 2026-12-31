// A one-minute lesson in an arena that cannot kill you. Each step is finished by doing it.
// `foes` are inert targets kept on the field; the cannon stays off until the step that teaches it.
export const TRAINING_STEPS = [
  {
    id: 'move',
    keys: 'Fly around with WASD or the arrow keys.',
    touch: 'Drag your left thumb to fly around.',
    goal: 500,
    progress: (t) => t.travelled,
    foes: [],
  },
  {
    id: 'tether',
    keys: 'The glowing tether is your main weapon. Drag it across all three drones.',
    touch: 'The glowing tether is your main weapon. Drag it across all three drones.',
    goal: 3,
    progress: (t) => t.tetherKills,
    foes: ['swarmer', 'swarmer', 'swarmer'],
  },
  {
    id: 'dash',
    keys: 'SHIFT dashes. Nothing can hurt you mid-dash, and it whips the Core around. Dash twice.',
    touch: 'DASH: nothing can hurt you mid-dash, and it whips the Core around. Dash twice.',
    goal: 2,
    progress: (t) => t.dashes,
    foes: ['swarmer', 'swarmer'],
  },
  {
    id: 'slam',
    keys: 'E plants the Core. Fly past a target, then press E again to slam the Core through it.',
    touch: 'ANCHOR plants the Core. Fly past a target, then tap RECALL to slam the Core through it.',
    goal: 1,
    progress: (t) => t.slams,
    slamOnly: true, // or the tether would cut the targets down on the way past
    foes: ['lancer', 'lancer', 'lancer'],
  },
  {
    id: 'vent',
    keys: 'Hold SPACE to fire. Shots build heat. Once VENT lights up, press R to blast and refill your shield.',
    touch: 'Your cannon now fires itself and builds heat. When VENT lights up, tap it to blast and refill your shield.',
    goal: 1,
    progress: (t) => t.vents,
    foes: ['splitter', 'splitter', 'lancer'],
  },
];

export const TRAINING_DONE_SECONDS = 2.6;

export function createTraining() {
  return { step: 0, doneTimer: 0, travelled: 0, tetherKills: 0, dashes: 0, slams: 0, vents: 0 };
}

export function getTrainingStep(training) {
  return TRAINING_STEPS[training.step] || null;
}

/** Moves on when the current goal is met. Returns true on a step change. */
export function advanceTraining(training) {
  const step = getTrainingStep(training);
  if (!step || step.progress(training) < step.goal) return false;
  training.step += 1;
  // Each lesson counts from zero, so an early dash or slam does not skip the one that explains it
  Object.assign(training, { travelled: 0, tetherKills: 0, dashes: 0, slams: 0, vents: 0 });
  return true;
}

export const cannonAllowed = (training) => !training || training.step >= TRAINING_STEPS.length - 1;
