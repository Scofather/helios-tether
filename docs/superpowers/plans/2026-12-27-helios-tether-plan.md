# Helios Tether Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build, verify, and publish **Helios Tether**, a zero-dependency tactical dual-body arena action-roguelite in `1280x720` HTML5 Canvas with spring-tether physics, thermal overclock gameplay, 18 upgrade synergies, procedural Web Audio, full Mable Desktop compliance, and GitHub Pages deployment to `scofathers`.

**Architecture:** Deterministic pure-JS ES module simulation (`src/math.js`, `src/reactor.js`, `src/enemies.js`, `src/upgrades.js`, `src/director.js`, `src/storage.js`, `src/game.js`) completely decoupled from DOM/Canvas so every mechanic is unit-tested via `node --test`. Thin browser adapters (`src/renderer.js`, `src/audio.js`, `src/main.js`) drive 60 FPS Canvas 2D rendering, Web Audio synthesis, keyboard/mouse input, and Mable `postMessage`/`localStorage` hooks, while `scripts/build.js` bundles a single-file `dist/index.html` for Mable `check_game` alongside root `index.html` for GitHub Pages.

**Tech Stack:** Native ES2023 Modules, HTML5 Canvas 2D, Web Audio API, Node.js (`node:test`, `node:assert/strict`), Mable Platform API (`mable-debug.js`, `round_end`, `mable-leaderboard`), GitHub Actions Pages.

**Spec:** `docs/superpowers/specs/2026-12-27-helios-tether-design.md`

## Global Constraints

- Logical arena dimensions: `1280 x 720` landscape (`ARENA_WIDTH = 1280`, `ARENA_HEIGHT = 720`).
- Zero external npm runtime dependencies; `npm test` runs `node --test tests/*.test.js`.
- Save key: `"mable:helios-tether"` via `localStorage.getItem` / `setItem`, serialized payload `< 512` bytes, wrapped in `try/catch` so missing/throwing `localStorage` never crashes.
- No external `<a href="...">` links anywhere in `index.html` (Mable `linksLeaveGame` rule).
- Include `<script data-mable-local-debug src="mable-debug.js"></script>` first in `<head>` and `<script type="application/json" id="mable-leaderboard">{"v":1,"better":"higher","unit":"points"}</script>`.
- Send `{ source: "mable-playable", type: "round_end", score }` via `window.parent.postMessage(..., "*")` exactly once when entering `gameover`, resetting the guard on `startRun()`.
- Prevent default browser scrolling on `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, and `Space`, take `window.focus()` on `pointerdown`, and support keyboard-only play via Auto-Target Assist when no mouse aim is active.

## Review Focus

1. **Zero-length or coincident ship/core positions:** Vector normalization and segment-to-circle distance must never return `NaN` when `ship.x === core.x && ship.y === core.y`.
2. **Blocked or corrupted `localStorage`:** `loadSave` / `writeSave` must return valid defaults when `localStorage` throws `SecurityError` or stores malformed/oversized JSON.
3. **Duplicate `round_end` emissions:** Calling `update()` repeatedly on the `gameover` state or taking fatal multi-hit damage in one frame must fire `onRoundEnd(score)` at most once per run.
4. **Anchor over-extension & recall stuck state:** If the ship moves beyond `maxAnchorSpan` (`460px`) or recalls while right on top of the Core, the Core must cleanly transition back to `orbit` without oscillating infinitely.
5. **Keyboard-only playtest startup & combat:** Pressing `Enter` or `Space` starts the run, `WASD`/Arrows move, and `Space` fires using Auto-Target Assist when the mouse has never moved, ensuring Mable's automated desktop playtester scores and moves immediately.

---

### Task 1: Vector Math, Spring Tether Physics & Segment Collision (`src/math.js`)

**Files:**
- Create: `src/math.js`
- Test: `tests/math.test.js`

**Interfaces:**
- Produces:
  - `clamp(val, min, max) -> number`
  - `vecLen(dx, dy) -> number`
  - `normalize(dx, dy) -> { x: number, y: number, len: number }` (returns `{ x: 0, y: 0, len: 0 }` when length `< 1e-8`)
  - `distToSegment(px, py, ax, ay, bx, by) -> { dist: number, t: number, closestX: number, closestY: number }`
  - `segmentHitsCircle(ax, ay, bx, by, cx, cy, radius) -> boolean`
  - `angleDiff(a, b) -> number` (shortest signed angle in `[-PI, PI]`)
  - `stepTetherCore(core, ship, opts, dt) -> void` (`opts`: `{ restLength, stiffness, damping, maxAnchorSpan, recallSpeed }`)

- [ ] **Step 1: Write failing unit tests in `tests/math.test.js`** covering zero-vector `normalize(0, 0)`, degenerate zero-length `distToSegment`, `segmentHitsCircle`, `angleDiff` wrap-around across `±PI`, spring pull toward `restLength`, `anchored` auto-recall past `maxAnchorSpan`, and `recalling` completion into `orbit`.
- [ ] **Step 2: Run `node --test tests/math.test.js` and verify RED.**
- [ ] **Step 3: Implement `src/math.js`** with pure deterministic math & spring physics.
- [ ] **Step 4: Run `node --test tests/math.test.js` and verify GREEN.**
- [ ] **Step 5: Commit Task 1.**

---

### Task 2: Thermal Reactor & Ship Chassis Definitions (`src/reactor.js`, `src/chassis.js`)

**Files:**
- Create: `src/chassis.js`
- Create: `src/reactor.js`
- Test: `tests/reactor.test.js`

**Interfaces:**
- Produces:
  - `CHASSIS` map (`vanguard`, `scythe`, `bastion`) and `getChassis(id)`
  - `createReactor(overrides?) -> ReactorState`
  - `getHeatZone(reactor) -> 'cold' | 'overclock' | 'critical' | 'overheated'`
  - `getReactorMultipliers(reactor) -> { fireRateMult, tetherDamageMult, tetherRadius, fluxMult, moveSpeedMult }`
  - `addReactorHeat(reactor, amount) -> boolean` (returns `true` if overheat lockout triggered at `100`)
  - `tryControlledVent(reactor) -> { ok: boolean, ventedHeat: number, blastDamage: number, shieldGrant: number }`
  - `stepReactor(reactor, dt) -> void`

- [ ] **Step 1: Write failing tests in `tests/reactor.test.js`** for Cold/Overclock/Critical zone multipliers, `Overclock Stabilizer` threshold widening (`30–90%`), Overheat Lockout at `100%` lasting `2.0s` and cooling to `25%`, Controlled Nova Vent requiring `heat >= 65` and not locked out, and passive cooling delay (`0.45s`).
- [ ] **Step 2: Run `node --test tests/reactor.test.js` and verify RED.**
- [ ] **Step 3: Implement `src/chassis.js` and `src/reactor.js`.**
- [ ] **Step 4: Run `node --test tests/reactor.test.js` and verify GREEN.**
- [ ] **Step 5: Commit Task 2.**

---

### Task 3: Enemy Archetypes, Directional Shields & Boss Behaviors (`src/enemies.js`)

**Files:**
- Create: `src/enemies.js`
- Test: `tests/enemies.test.js`

**Interfaces:**
- Consumes: `normalize`, `angleDiff`, `clamp` from `src/math.js`
- Produces:
  - `ENEMY_TYPES` (`swarmer`, `lancer`, `sniper`, `leech`, `splitter`, `shard`, `boss_warden`, `boss_leviathan`)
  - `createEnemy(type, x, y, waveScale?, eliteMod?) -> Enemy`
  - `applyDamageToEnemy(enemy, rawDamage, sourceType, hitAngle?) -> { dealt: number, shielded: boolean, killed: boolean, cleanSever: boolean, spawned: Enemy[] }` (`sourceType`: `'cannon' | 'tether' | 'slam' | 'vent' | 'aura' | 'arc'`)
  - `stepEnemyAI(enemy, context, dt) -> { projectiles: Projectile[], leechDrain: number }`

- [ ] **Step 1: Write failing tests in `tests/enemies.test.js`** verifying:
  - `lancer` reduces frontal `'cannon'` damage by `75%` within `±70°` of facing, while flanking `'cannon'` and `'tether'`/`'slam'` deal `100%` damage.
  - `splitter` spawns `3` `'shard'` enemies when killed by `'cannon'`, and `0` shards (`cleanSever: true`) when killed by `'tether'`, `'slam'`, or `'vent'`.
  - `sniper` telegraphs for `1.1s` before emitting a rail projectile.
  - `leech` seeks `core` and latches within `36px`, emitting positive `leechDrain`, and detaches on Core `'recalling'`.
  - `boss_warden` and `boss_leviathan` execute phase transitions and emit patterned attacks.
- [ ] **Step 2: Run `node --test tests/enemies.test.js` and verify RED.**
- [ ] **Step 3: Implement `src/enemies.js`.**
- [ ] **Step 4: Run `node --test tests/enemies.test.js` and verify GREEN.**
- [ ] **Step 5: Commit Task 3.**

---

### Task 4: 18 Upgrade Synergies, Wave Director & Persistent Save Storage (`src/upgrades.js`, `src/director.js`, `src/storage.js`)

**Files:**
- Create: `src/upgrades.js`
- Create: `src/director.js`
- Create: `src/storage.js`
- Test: `tests/progression.test.js`

**Interfaces:**
- Produces:
  - `UPGRADES` (18 modules across 4 trees with `maxRanks`, `isKeystone`, `apply(stats)`)
  - `rollUpgradeChoices(acquiredMap, rng, count = 3) -> UpgradeDef[]`
  - `computePlayerStats(chassisId, acquiredMap, workshopRanks) -> PlayerStats`
  - `buildWavePlan(waveNumber) -> { wave: number, isBossWave: boolean, bossType: string | null, spawns: Array<{ type: string, delay: number, elite: string | null }> }`
  - `SAVE_KEY = 'mable:helios-tether'`
  - `loadSave(storageLike?) -> SaveData`
  - `writeSave(saveData, storageLike?) -> boolean`
  - `purchaseWorkshopUpgrade(saveData, key) -> { ok: boolean, save: SaveData }`

- [ ] **Step 1: Write failing tests in `tests/progression.test.js`** verifying 18 distinct upgrades, non-duplicate 3-choice draft rolls respecting `maxRanks`, boss wave generation on waves 3 & 6 + elite scaling on waves 7+, compact `< 512` byte JSON save serialization, and resilience when `localStorage` throws or contains corrupt JSON.
- [ ] **Step 2: Run `node --test tests/progression.test.js` and verify RED.**
- [ ] **Step 3: Implement `src/upgrades.js`, `src/director.js`, and `src/storage.js`.**
- [ ] **Step 4: Run `node --test tests/progression.test.js` and verify GREEN.**
- [ ] **Step 5: Commit Task 4.**

---

### Task 5: Deterministic Full Game Simulation & Round Lifecycle (`src/game.js`)

**Files:**
- Create: `src/game.js`
- Test: `tests/game.test.js`

**Interfaces:**
- Consumes: Tasks 1–4 modules
- Produces:
  - `createGame(options?) -> GameInstance` (`options`: `{ storage, onRoundEnd, onEvent, rng }`)
  - States: `'title' | 'playing' | 'levelup' | 'paused' | 'gameover'`
  - Methods/Actions: `startRun(chassisId)`, `step(dt, input)`, `selectUpgrade(upgradeId)`, `togglePause()`, `buyWorkshop(itemKey)`

- [ ] **Step 1: Write failing integration tests in `tests/game.test.js`** verifying:
  - Title → `startRun('vanguard')` → `'playing'` state initialization.
  - Keyboard-only input (`fire: true, pointerActive: false`) auto-aims at nearest enemy and builds Reactor Heat.
  - Tether contact damages enemies along the ship–core segment; Phase Dash (`dashPressed: true`) vaporizes enemy projectiles along the tether (and triggers *Kinetic Harvester* shield/CD refund when equipped).
  - Flux collection triggers `'levelup'` pause with 3 choices, and `selectUpgrade` resumes `'playing'`.
  - Player death transitions to `'gameover'`, persists best score & Solar Cores, and invokes `onRoundEnd(score)` **exactly once** even if `step()` continues running.
- [ ] **Step 2: Run `node --test tests/game.test.js` and verify RED.**
- [ ] **Step 3: Implement `src/game.js`.**
- [ ] **Step 4: Run `npm test` (full suite) and verify GREEN.**
- [ ] **Step 5: Commit Task 5.**

---

### Task 6: Canvas Renderer, Procedural Web Audio, HUD/UI, Mable Integration & Single-File Builder

**Files:**
- Create: `src/renderer.js`
- Create: `src/audio.js`
- Create: `src/main.js`
- Create: `styles.css`
- Create: `index.html`
- Create: `scripts/build.js`
- Test: `tests/build.test.js`

- [ ] **Step 1: Write failing build/compliance test in `tests/build.test.js`** verifying `scripts/build.js` produces `dist/index.html` containing `#mable-leaderboard`, `round_end` postMessage logic, no external `<a href=` links, valid inline module code, and `index.html` includes `<script data-mable-local-debug src="mable-debug.js"></script>`.
- [ ] **Step 2: Run `node --test tests/build.test.js` and verify RED.**
- [ ] **Step 3: Implement `src/audio.js` (procedural Web Audio synth + SFX), `src/renderer.js` (1280x720 gravity-warped grid, glowing tether/core/chassis/boss visuals, telegraphs, particles, HUD), `src/main.js` (input handling, Mable `window.__MABLE_TUNING__`, overlay UI for Chassis Select, Workshop, Upgrade Draft, Pause, and Run Summary), `styles.css`, `index.html`, and `scripts/build.js`.**
- [ ] **Step 4: Run `npm run build` and `npm test` and verify GREEN.**
- [ ] **Step 5: Commit Task 6.**

---

### Task 7: Subagent Code Review, Chrome DevTools Playtest & Mable `check_game` Verification

- [ ] **Step 1: Dispatch fresh code-review subagent** against the git branch, spec, and Review Focus items; fix any Critical/Important findings with RED→GREEN tests.
- [ ] **Step 2: Serve/open game in Chrome DevTools MCP**, verify zero console errors, capture Title/Workshop, Live Combat + Tether/Overclock HUD, and Upgrade/GameOver screenshots, and verify keyboard + mouse responsiveness.
- [ ] **Step 3: Run Mable `check_game`** (`platform: "desktop"`, `title: "Helios Tether"`, `leaderboard: { better: "higher", unit: "points" }`) against `dist/index.html` and resolve any reported warnings/issues.

---

### Task 8: Documentation, GitHub Pages Workflow & Push to `scofathers` GitHub

- [ ] **Step 1: Write detailed `README.md`** (controls, thermal reactor loop, chassis & enemy codex, architecture, testing/build commands) and `.github/workflows/pages.yml` for automatic GitHub Pages deployment.
- [ ] **Step 2: Commit all verified files and push repository to `scofathers/helios-tether` via `gh repo create`.**
