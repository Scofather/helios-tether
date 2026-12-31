// Plays both games in a real browser at several sizes and reports what looks broken.
// Usage: npm run playtest -- [--game helios|lantern] [--size "phone upright"] [--seconds 30] [--root folder] [--out folder]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { findLayoutProblems, findPictureProblems } from './playtest/checks.js';
import { measureScreen, samplePicture } from './playtest/probe.js';
import { groupProblems, renderReport } from './playtest/report.js';
import { GAMES, SIZES } from './playtest/games.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AT_ONCE = 4; // more would slow the games down and blame them for it
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function fail(message) {
  console.error(message);
  process.exit(2);
}

function readOptions() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        game: { type: 'string' },
        size: { type: 'string' },
        seconds: { type: 'string', default: '30' },
        root: { type: 'string', default: REPO },
        out: { type: 'string', default: path.join(REPO, 'playtest-report') },
      },
    }));
  } catch (e) {
    fail(e.message);
  }
  const seconds = Number(values.seconds);
  if (!(seconds > 0)) fail('--seconds must be a number above 0');
  if (values.game && !Object.hasOwn(GAMES, values.game)) fail(`--game must be one of: ${Object.keys(GAMES).join(', ')}`);
  const sizes = SIZES.filter((s) => !values.size || s.name === values.size);
  if (!sizes.length) fail(`--size must be one of: ${SIZES.map((s) => s.name).join(', ')}`);
  return { seconds, sizes, games: values.game ? [GAMES[values.game]] : Object.values(GAMES), root: path.resolve(values.root), out: path.resolve(values.out) };
}

function loadBrowser() {
  try {
    return createRequire(import.meta.url)('playwright').chromium;
  } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e;
    return fail('The playtest needs a browser. Run: npm install && npx playwright install chromium');
  }
}

function serve(root) {
  const server = http.createServer((req, res) => {
    let file;
    try {
      file = path.join(root, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    } catch (_) {
      res.writeHead(400).end();
      return;
    }
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (err, body) => {
      if (err) res.writeHead(404).end();
      else res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body);
    });
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/** What a journey in games.js can do: press things, look at screens, play. Everything it notices lands in `screens`. */
function createPlayer({ page, touch, cdp, game, seconds, shoot }) {
  const screens = [];
  const status = () => page.evaluate(game.status);
  let turn = 0;

  async function look(name, scope) {
    await wait(450); // let the screen settle
    if (!(await page.locator(scope).first().isVisible())) throw new Error(`the "${name}" screen did not open`);
    const problems = findLayoutProblems(await page.evaluate(measureScreen, scope), { touch });
    screens.push({ name, shot: await shoot(name), problems });
  }

  async function press(selector, { ifStill } = {}) {
    const target = page.locator(selector).first();
    try {
      await (touch ? target.tap({ timeout: 4000 }) : target.click({ timeout: 4000 }));
    } catch (e) {
      // A level-up can take the button away between deciding to press it and pressing it
      if (ifStill && (await status()).mode !== ifStill) return;
      throw new Error(`could not press ${selector}: ${e.message.split('\n')[0]}`);
    }
  }

  async function sample(phase) {
    const before = await status();
    const picture = await page.evaluate(samplePicture, { selector: game.canvas, gap: 400 });
    const after = await status();
    if (before.mode !== after.mode || after.clock < before.clock) return null; // something came up meanwhile
    return { phase, ...picture, clock: after.clock - before.clock };
  }

  async function until(mode) {
    for (let i = 0; i < 40; i++) {
      if ((await status()).mode === mode) return;
      await wait(100);
    }
    throw new Error(`expected the game to be "${mode}", but it is "${(await status()).mode}"`);
  }

  // Brings on a screen that takes long play to reach, by way of one of the set-ups in games.js
  async function skip(setUp, { mode, name, scope }) {
    for (let i = 0; i < 80; i++) {
      const now = (await status()).mode;
      if (now === mode) {
        await look(name, scope);
        return;
      }
      if (now === 'playing') await page.evaluate(setUp);
      else if (game.interruptions[now]) await backToPlay();
      await wait(100);
    }
    throw new Error(`the "${name}" screen did not come up; the game is "${(await status()).mode}"`);
  }

  // Gets past level-ups, charms and lost runs, looking at each kind once
  async function backToPlay() {
    for (let i = 0; i < 40; i++) {
      const { mode } = await status();
      if (mode === 'playing') return;
      const stop = game.interruptions[mode];
      if (!stop) {
        await wait(200);
        continue;
      }
      if (!screens.some((s) => s.name === stop.name)) await look(stop.name, stop.scope);
      else await wait(400);
      await press(stop.next);
      await wait(100);
    }
    throw new Error(`play did not carry on; the game is "${(await status()).mode}"`);
  }

  return {
    touch,
    screens,
    look,
    press,
    skip,
    key: (code) => page.keyboard.press(code),
    async holdKeys(codes, ms) {
      for (const code of codes) await page.keyboard.down(code);
      await wait(ms);
      for (const code of codes) await page.keyboard.up(code);
    },
    async dragThumb([fx, fy], [dx, dy], ms) {
      const { width, height } = page.viewportSize();
      const [x, y] = [width * fx, height * fy];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] });
      await wait(ms);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    async play() {
      await until('playing');
      await wait(450);
      const controls = async () => findLayoutProblems(await page.evaluate(measureScreen, game.controls), { touch });
      screens.push({ name: 'start of play', problems: await controls(), shot: await shoot('start of play') });
      const samples = [];
      const end = Date.now() + seconds * 1000;
      while (Date.now() < end) {
        await backToPlay();
        await game.act(this, turn);
        turn += 1;
        if ((await status()).mode === 'playing') samples.push(await sample('playing'));
      }
      await backToPlay();
      const problems = [...findPictureProblems(samples.filter(Boolean)), ...(await controls())];
      if (!samples.some(Boolean)) problems.push({ kind: 'stuck', what: 'Play', detail: 'was interrupted every time the picture was checked; try a longer --seconds' });
      screens.push({ name: `after ${seconds}s of play`, shot: await shoot('after play'), problems });
    },
    async pause({ button, name, scope, mode }) {
      // A level-up may arrive first, so clear the way and try again
      for (let i = 0; i < 4 && (await status()).mode !== mode; i++) {
        await backToPlay();
        await (touch ? press(button, { ifStill: 'playing' }) : page.keyboard.press('Escape'));
        await wait(200);
      }
      await until(mode);
      if (!name) return;
      await look(name, scope);
      const still = await sample('paused');
      if (still) screens.at(-1).problems.push(...findPictureProblems([still]));
    },
    async resumed() {
      await until('playing');
      let moving = null;
      for (let i = 0; i < 5 && !moving; i++) {
        await backToPlay();
        moving = await sample('playing');
      }
      const problems = moving ? findPictureProblems([moving]) : [{ kind: 'stuck', what: 'Play', detail: 'could not be checked after resuming' }];
      screens.push({ name: 'resumed', shot: await shoot('resumed'), problems });
    },
  };
}

async function playtest(browser, origin, game, size, { seconds, out }) {
  const { touch = false, width, height, name } = size;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = new Set();
  page.on('pageerror', (e) => errors.add(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.add(m.text()));
  page.on('requestfailed', (r) => errors.add(`could not load ${new URL(r.url()).pathname}`));
  // Players never get this one: it is a helper for local development
  await page.route('**/mable-debug.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));

  let shots = 0;
  const shoot = async (label) => {
    shots += 1;
    const file = `${game.name} ${name} ${String(shots).padStart(2, '0')} ${label}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await page.screenshot({ path: path.join(out, `${file}.jpg`), type: 'jpeg', quality: 80 });
    return `${file}.jpg`;
  };
  const player = createPlayer({ page, touch, cdp: touch ? await context.newCDPSession(page) : null, game, seconds, shoot });
  const problems = [];
  let shot = '';
  try {
    await page.goto(origin + game.path);
    await game.journey(player);
  } catch (e) {
    problems.push({ kind: 'stuck', what: 'The playtest stopped', detail: e.message.split('\n')[0] });
    shot = await shoot('stopped here').catch(() => '');
  }
  for (const message of errors) problems.push({ kind: 'error', what: 'The page', detail: message.split('\n')[0] });
  if (problems.length) player.screens.push({ name: 'whole visit', shot, problems });
  await context.close();
  const missed = Object.values(game.interruptions).map((s) => s.name).filter((n) => !player.screens.some((s) => s.name === n));
  return { game: game.name, size: name, screens: player.screens, missed };
}

const options = readOptions();
const chromium = loadBrowser();
fs.mkdirSync(options.out, { recursive: true });
const server = await serve(options.root);
const origin = `http://127.0.0.1:${server.address().port}`;
const jobs = options.games.flatMap((game) => options.sizes.map((size) => ({ game, size })));
const results = [];
let browser;
try {
  browser = await chromium.launch();
  const queue = [...jobs.entries()];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [i, { game, size }] = next;
      results[i] = await playtest(browser, origin, game, size, options);
      console.log(`Played ${game.name}, ${size.name}`);
    }
  }));
} finally {
  await browser?.close();
  server.close();
}

const report = path.join(options.out, 'index.html');
fs.writeFileSync(report, renderReport(results));
const groups = groupProblems(results);
for (const g of groups) console.log(`- ${g.title}: ${g.what} ${g.detail} (${g.game}: ${g.screens.join(', ')}; ${g.sizes.join(', ')})`);
console.log(`${groups.length || 'No'} ${groups.length === 1 ? 'problem' : 'problems'} found. Report: ${report}`);
process.exitCode = groups.length ? 1 : 0;
