const TITLES = {
  error: 'Script error',
  stuck: 'Could not carry on',
  blank: 'Blank picture',
  frozen: 'Frozen picture',
  'not-paused': 'Pause does not pause',
  'off-screen': 'Button off-screen',
  covered: 'Button covered',
  overlap: 'Buttons overlap',
  'small-target': 'Too small for a thumb',
  'text-cut': 'Text cut off',
  'text-under': 'Text behind a button',
  'text-spill': 'Text outside its box',
  'text-squeezed': 'Text squeezed',
};
const ORDER = Object.keys(TITLES);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** One entry per distinct problem, worst kind first, with every screen and size it appears at. */
export function groupProblems(results) {
  const groups = new Map();
  for (const { game, size, screens } of results) {
    for (const { name, shot, problems } of screens) {
      for (const p of problems) {
        const key = [game, p.kind, p.what].join('\n');
        if (!groups.has(key)) groups.set(key, { ...p, title: TITLES[p.kind], game, shot, screens: [], sizes: [] });
        const { screens: seen, sizes } = groups.get(key);
        if (!seen.includes(name)) seen.push(name);
        if (!sizes.includes(size)) sizes.push(size);
      }
    }
  }
  return [...groups.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

export function renderReport(results) {
  const groups = groupProblems(results);
  const rows = groups.map((g) => `<tr><td>${esc(g.title)}</td><td>${esc(g.what)}: ${esc(g.detail)}</td><td>${esc(g.game)}: ${esc(g.screens.join(', '))}</td><td>${esc(g.sizes.join(', '))}</td><td>${g.shot ? `<a href="${esc(g.shot)}">See it</a>` : ''}</td></tr>`);
  const runs = results.map((r) => `<h2>${esc(r.game)}, ${esc(r.size)}</h2>
${r.missed?.length ? `<p>Not reached this time, so not checked: ${esc(r.missed.join(', '))}.</p>` : ''}
<div class="shots">${r.screens.filter((s) => s.shot).map((s) => `<figure><a href="${esc(s.shot)}"><img loading="lazy" src="${esc(s.shot)}" alt="${esc(`${r.game}, ${r.size}, ${s.name}`)}"></a><figcaption>${esc(s.name)}${s.problems.length ? `<strong> ${s.problems.length} to look at</strong>` : ''}</figcaption></figure>`).join('')}</div>`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Playtest report</title>
<style>
:root { color-scheme: light dark; --line: #8886; }
body { max-width: 1200px; margin: 0 auto; padding: 24px 16px; font: 16px/1.5 system-ui, sans-serif; }
h1, h2 { line-height: 1.2; }
h2 { margin-top: 40px; }
.table { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; }
th, td { padding: 8px 12px 8px 0; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
.shots { display: flex; flex-wrap: wrap; gap: 16px; }
figure { margin: 0; }
img { display: block; height: 220px; max-width: 100%; object-fit: contain; border: 1px solid var(--line); }
figcaption { font-size: 14px; }
</style>
</head>
<body>
<h1>Playtest report</h1>
<p>${groups.length ? `${groups.length} ${groups.length === 1 ? 'problem' : 'problems'} found.` : 'No problems found.'} Phones are emulated. Words drawn inside the game picture are not measured.</p>
${rows.length ? `<div class="table"><table><thead><tr><th>Problem</th><th>What</th><th>Where</th><th>Sizes</th><th></th></tr></thead><tbody>${rows.join('\n')}</tbody></table></div>` : ''}
${runs.join('\n')}
</body>
</html>
`;
}
