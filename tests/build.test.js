import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSingleFileGame, buildServiceWorker } from '../scripts/build.js';

test('index.html and built dist/index.html satisfy Mable desktop platform and single-file bundle rules', () => {
  const outPath = buildSingleFileGame();
  assert.ok(fs.existsSync(outPath), 'dist/index.html should exist after build');

  const rootHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const distHtml = fs.readFileSync(outPath, 'utf8');

  // 1. Root index.html includes mable-debug.js with data-mable-local-debug in <head>
  assert.match(rootHtml, /<script\s+data-mable-local-debug\s+src="mable-debug\.js"><\/script>/);

  // 2. Both include Mable leaderboard JSON declaration
  const lbPattern = /<script\s+type="application\/json"\s+id="mable-leaderboard">\{"v":1,"better":"higher","unit":"points"\}<\/script>/;
  assert.match(rootHtml, lbPattern);
  assert.match(distHtml, lbPattern);

  // 3. No external <a href="..."> links anywhere (Mable linksLeaveGame rule)
  assert.doesNotMatch(rootHtml, /<a\s+[^>]*href=/i);
  assert.doesNotMatch(distHtml, /<a\s+[^>]*href=/i);

  // 4. dist/index.html inlines styles & scripts with no leftover relative module imports or local-debug tag
  assert.doesNotMatch(distHtml, /data-mable-local-debug/);
  assert.doesNotMatch(distHtml, /^\s*import\s+.*from\s+['"]\.\//m);
  assert.doesNotMatch(distHtml, /^\s*export\s+(function|const|let|class)/m);
  assert.match(distHtml, /mable-playable/);
  assert.match(distHtml, /round_end/);

  // 5. Mable progress_saving static check & start/loading screen markers
  assert.match(distHtml, /window\.localStorage\.getItem\(/);
  assert.match(distHtml, /window\.localStorage\.setItem\(/);
  assert.match(distHtml, /data-mable-loading/);
  assert.match(distHtml, /data-screen="title"/);
});

test('installed app: every offline file exists, imports are covered, and the single file stays standalone', () => {
  const sw = fs.readFileSync(buildServiceWorker(), 'utf8');
  const files = JSON.parse(sw.match(/const FILES = (\[[\s\S]*?\]);/)[1]);
  for (const file of files.filter((f) => f !== './')) assert.ok(fs.existsSync(path.resolve(file)), `${file} is missing`);
  // A module missing from the list would break the game offline
  for (const file of fs.readdirSync('src')) assert.ok(files.includes(`./src/${file}`), `src/${file} is not cached`);
  assert.match(sw, /helios-tether-[0-9a-f]{12}/);

  const manifest = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
  assert.equal(manifest.orientation, 'landscape');
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.resolve(icon.src)));

  const dist = fs.readFileSync(buildSingleFileGame(), 'utf8');
  assert.doesNotMatch(dist, /rel="manifest"\s+href|apple-touch-icon/);
});
