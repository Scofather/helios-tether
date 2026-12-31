// Everything that describes a land or a charm. No behaviour here.
export const WORLD_H = 560;
export const WATCH_SECONDS = 32;

export const FOES = {
  crawler: { hp: 1, r: 26, speed: 76, z: 0.72 },
  crow: { hp: 1, r: 26, speed: 100, z: 0.72 },
  mask: { hp: 2, r: 32, speed: 118, z: 0.8 },
  blot: { hp: 1, r: 40, speed: 38, z: 1 },
  blotling: { hp: 1, r: 20, speed: 78, z: 0.5 },
  snuffer: { hp: 1, r: 22, speed: 125, z: 0.7 },
  angler: { hp: 1, r: 30, speed: 0, z: 0.85 },
};

// Said once, the first time each creature matters
export const FOE_HINTS = {
  crow: 'When its eyes turn red, it is about to dive.',
  mask: 'It only moves when your light is off it.',
  blot: 'It drinks your embers. Hit it, then hit what is left.',
  snuffer: 'It clings to the lantern and drinks the light. Swing hard to shake it off.',
  angler: 'Not every light out there is an ember.',
};

// `mix` is what each watch sends: [type, weight]
export const LANDS = [
  {
    id: 'orchard', name: 'The Red Orchard', boss: 'centipede', bossHint: 'Something long is moving out there. Strike its head.',
    mix: [[['crawler', 1]], [['crawler', 3], ['crow', 2]], [['crawler', 3], ['crow', 2], ['mask', 1]]],
    bands: ['#f4b272', '#ec9861', '#e4855c', '#d9765f'], edge: '#ffe3b0', shade: '#7c3b5e', trunk: '#64294f', soft: '#2f7f78', bloom: '#e8433f', top: '#ffdc96', night: '#0d090d', tint: '#a35a5e',
    decor: ['grass', 'stone', 'grass', 'tree', 'grass', 'pool'],
  },
  {
    id: 'snow', name: 'The Snow Pines', boss: 'stag', bossHint: 'Let it charge. It cannot turn, and the edge will stop it.', wind: true, job: 'fires',
    mix: [[['crawler', 3], ['snuffer', 1]], [['crow', 2], ['snuffer', 2], ['mask', 1]], [['crow', 2], ['snuffer', 2], ['mask', 2], ['blot', 1]]],
    bands: ['#eef2f3', '#d6e2ea', '#bfd1df', '#a9c0d4'], edge: '#ffffff', shade: '#4a5f86', trunk: '#4a587c', soft: '#5d86a6', bloom: '#dc4a5c', top: '#ffffff', night: '#080a12', tint: '#6f84ab',
    decor: ['pine', 'stone', 'pine', 'grass', 'pine', 'stone'],
  },
  {
    id: 'marsh', name: 'The Lotus Marsh', boss: 'heron', bossHint: 'It strikes where it looks. When its beak sticks fast, hit it.', job: 'boat',
    mix: [[['crawler', 5], ['blot', 1]], [['crawler', 3], ['crow', 2], ['blot', 1]], [['crawler', 3], ['crow', 2], ['blot', 1], ['mask', 1]]],
    bands: ['#c3cf8e', '#a3bd8a', '#86a98a', '#6f988c'], edge: '#f3f2bd', shade: '#24505a', trunk: '#2b5560', soft: '#2c7363', bloom: '#f28ba0', top: '#f7e6b4', night: '#070d0e', tint: '#4f7a78',
    decor: ['reed', 'lily', 'reed', 'pool', 'grass', 'lily'],
  },
  {
    id: 'city', name: 'The Paper City', boss: 'twins', bossHint: 'Two of them, and one light.', posts: 4, job: 'windows',
    // Where its houses stand, as shares of the land. Anything past the last one is a stone.
    street: [[0.1, 0.34], [0.3, 0.2], [0.55, 0.2], [0.8, 0.27], [0.9, 0.56], [0.68, 0.74], [0.42, 0.68], [0.17, 0.77]],
    mix: [[['crawler', 2], ['crow', 2], ['angler', 1]], [['crawler', 2], ['crow', 2], ['mask', 2], ['angler', 1]], [['crawler', 2], ['mask', 2], ['snuffer', 1], ['crow', 2], ['angler', 1]]],
    bands: ['#ecc078', '#d49c6c', '#b57a86', '#94668f'], edge: '#ffe9b8', shade: '#3f2a5c', trunk: '#4a3270', soft: '#6f5196', bloom: '#ffb84d', top: '#ffe2a4', night: '#0b0812', tint: '#7d5a94',
    decor: ['house', 'grass', 'house', 'stone', 'house', 'grass'],
  },
  {
    id: 'well', name: 'The Inkwell', boss: 'inkmoth', bossHint: 'It is what you would be with no light at all.', posts: 2, job: 'seals',
    mix: [[['crawler', 4], ['mask', 1], ['blot', 1]], [['crawler', 2], ['crow', 2], ['snuffer', 2], ['angler', 1]], [['crawler', 2], ['mask', 3], ['crow', 2], ['snuffer', 1], ['blot', 1], ['angler', 1]]],
    bands: ['#de7a62', '#c4585a', '#a24452', '#80374c'], edge: '#ffc79a', shade: '#33112b', trunk: '#4d1838', soft: '#7a2b4a', bloom: '#ffb04a', top: '#ffd2a0', night: '#0b0509', tint: '#94394f',
    decor: ['spire', 'grass', 'spire', 'stone', 'grass', 'spire'],
  },
];

export const CHARMS = {
  longString: { name: 'Long string', desc: 'The lantern swings wider, and catches what it nearly missed.' },
  bigLantern: { name: 'Great lantern', desc: 'It hits a third more around it.' },
  richEmbers: { name: 'Rich embers', desc: 'Every ember gives nearly twice the light.' },
  extraWing: { name: 'Fourth wing', desc: 'You can be caught once more.' },
  slowWick: { name: 'Slow wick', desc: 'The light fades a third slower.' },
  firefly: { name: 'Firefly', desc: 'A friend circles you and burns what comes close.' },
  flare: { name: 'Homecoming flare', desc: 'A pulled lantern bursts when it reaches you.' },
  hotGlass: { name: 'Hot glass', desc: 'Set down, the lantern burns what gathers, and wastes no light.' },
  quickWings: { name: 'Quick wings', desc: 'You fly a fifth faster, and slip away for longer when caught.' },
  secondBreath: { name: 'Second breath', desc: 'Once a night, being caught for the last time is not the end.' },
  emberCall: { name: 'Ember call', desc: 'Embers come to you from anywhere.' },
  moonEyes: { name: 'Moon eyes', desc: 'You see further in the dark, and what comes near you slows.' },
};

/** Where the scenery stands. Shared, so what is drawn and what can burn are the same things. `x` is 0 to 1; `depth` is how far down a well. */
export function layScenery(land, width, depth = 0) {
  const { decor, street } = LANDS[land];
  const items = Array.from({ length: Math.round((width * WORLD_H) / 36000) }, (_, i) => ({
    i, k: decor[i % decor.length], n: i % 12, size: 0.66 + (i % 12) * 0.027, seed: (i % 12) * 13 + 5 + land,
    u: (i * 0.7549 + 0.12 + land * 0.17 + depth * 0.37) % 1, y: WORLD_H * (0.1 + 0.9 * ((i * 0.5698 + 0.3) % 1)),
  }));
  if (street) {
    items.filter((o) => o.k === 'house').forEach((o, n) => {
      if (street[n]) Object.assign(o, { u: street[n][0], y: WORLD_H * street[n][1] });
      else o.k = 'stone';
    });
  }
  return items;
}
export const BURNS = new Set(['grass', 'reed', 'tree', 'pine', 'house', 'spire']);

export const MOTHS_PER_NIGHT = 3;

// The daily Long Night has one of these. The day picks it, so everyone gets the same.
export const OMENS = {
  gale: { name: 'Gale', desc: 'The wind never rests for long.' },
  drought: { name: 'Drought', desc: 'Everything catches fire, and fire runs.' },
  lamplight: { name: 'Lamplight', desc: 'Four street lamps in every land.' },
  swarm: { name: 'Swarm', desc: 'Far more of them, and far more embers.' },
  hush: { name: 'Hush', desc: 'Their eyes are closed. You will not see them coming.' },
};
export const omenOf = (day) => Object.keys(OMENS)[day % Object.keys(OMENS).length];
/** Days since 1970 in UTC: one number that is the same everywhere. */
export const dayNumber = (ms = Date.now()) => Math.floor(ms / 86400000);
