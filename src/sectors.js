// One look per stretch between bosses, so distance travelled is visible. The last one is the endless deep.
export const SECTORS = [
  { base: ['#050814', '#0b1329'], clouds: ['180, 83, 9', '76, 29, 149', '14, 116, 144'], sun: '251, 146, 60', sunAt: [1190, 700, 170] },
  { base: ['#04100f', '#0a1f24'], clouds: ['4, 90, 70', '14, 116, 144', '30, 64, 175'], sun: '45, 212, 191', sunAt: [110, 640, 130] },
  { base: ['#0f0514', '#1f0a26'], clouds: ['157, 23, 77', '88, 28, 135', '30, 27, 75'], sun: '232, 121, 249', sunAt: [1150, 90, 210] },
  { base: ['#100404', '#240a0a'], clouds: ['153, 27, 27', '124, 45, 18', '69, 10, 10'], sun: '248, 113, 113', sunAt: [640, 860, 300] },
];

export function getSectorIndex(wave) {
  return Math.min(SECTORS.length - 1, Math.floor((Math.max(1, wave) - 1) / 3));
}

// Kept low so that enemies in front of the glow still stand out: tests/training.test.js checks the contrast
export const CLOUD_ALPHA = 0.14;
export const SUN_ALPHA = 0.17;

/** The brightest colour a sector's backdrop reaches, right at the edge of its sun, as [r, g, b]. */
export function getBrightestBackdrop(sector) {
  const parse = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const over = (under, rgb, alpha) => under.map((v, i) => v * (1 - alpha) + Number(rgb.split(',')[i]) * alpha);
  return over(over(parse(sector.base[1]), sector.clouds[0], CLOUD_ALPHA), sector.sun, SUN_ALPHA);
}
