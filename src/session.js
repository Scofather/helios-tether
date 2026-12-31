// Small pure helpers for the page around the game: seeds in links, shared results, tips, frame timing.
const MAX_SIM_STEP = 1 / 60;

/** Splits a slow frame into short steps so a phone at 20 FPS runs at full speed without tunnelling. */
export function splitFrame(dt) {
  const steps = Math.max(1, Math.ceil(dt / MAX_SIM_STEP - 0.01));
  return { steps, dt: dt / steps };
}

/** Reads a challenge seed from a link such as `?seed=SOLAR-1234`; anything else is ignored. */
export function parseSeedParam(search) {
  const raw = (new URLSearchParams(search || '').get('seed') || '').trim().toUpperCase();
  return /^[A-Z0-9-]{1,24}$/.test(raw) ? raw : '';
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function buildShareText(summary, chassisName, pageUrl = '') {
  const lines = [
    `☀ HELIOS TETHER — ${summary.seed}`,
    `${summary.score.toLocaleString('en-US')} pts • Wave ${summary.wave} • ${formatDuration(summary.seconds)} • ${chassisName}`,
  ];
  if (pageUrl) lines.push(`Beat it: ${pageUrl}?seed=${encodeURIComponent(summary.seed)}`);
  return lines.join('\n');
}

const TIPS = [
  ['Lancer', 'Lancer shields only stop bolts from the front. Drag the tether across them, or anchor and slam from behind.'],
  ['Sniper', 'A Sniper locks its aim just before firing. Dash sideways when the line turns white.'],
  ['Leech', 'Leeches ride the Core. Anchor and Recall, or Nova Vent, to shake them off.'],
  ['Beam', 'Your Core blocks the Leviathan beam. Keep it between you and the boss, or dash through.'],
  ['Umbra', 'The Umbra Weaver shrugs off bolts until your tether or a slam tears its veil. Slip through the gap in its rings.'],
  ['Leviathan', 'Dashing drags the tether through spears and vaporizes them.'],
  ['Warden', 'In overdrive the Warden shows a line before it lunges. Step off the line, then slam it.'],
  ['Shard', 'Finish Splitters with the tether, a slam or a vent and they leave no shards.'],
  ['Splitter', 'Finish Splitters with the tether, a slam or a vent and they leave no shards.'],
  ['Swarmer', 'Swarmers chase in a line. Dash past them and let the tether sweep the pack.'],
];

/** On every other run after the third, points at a technique the player has not found yet. */
export function getTechniqueNudge(goals, runs) {
  const unfound = goals.filter((g) => g.technique && !g.done);
  if (runs < 3 || runs % 2 === 0 || unfound.length === 0) return '';
  return unfound[Math.floor(runs / 2) % unfound.length].hint;
}

export function getDeathTip(killedBy = '') {
  const match = TIPS.find(([key]) => killedBy.includes(key));
  return match ? match[1] : 'Vent at 65% heat or more: it hits everything close and refills your shield.';
}
