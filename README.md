# Helios Tether

> **Also here: [Lantern](https://scofather.github.io/helios-tether/lantern/)**, a separate game about towing a light through a paper world being eaten by ink. Code in `lantern/`, design in `docs/superpowers/specs/2026-12-31-lantern-design.md`, single-file build in `dist/lantern.html`. `npm run simulate:lantern` plays its nights with scripted players.

> **And [Helios Transit](https://scofather.github.io/helios-tether/transit/)**, a mission planner for the real Solar System: true planet positions, launch windows, gravity assists and a view from the ship. Code in `transit/`, design in `docs/superpowers/specs/2026-12-31-helios-transit-design.md`, single-file build in `dist/transit.html`.
>
> ![Helios Transit: Saturn from Voyager 2](docs/transit.webp)

**[Play in your browser](https://scofather.github.io/helios-tether/)**

![Helios Tether gameplay](docs/preview.webp)

**Helios Tether** is a zero-dependency tactical dual-body arena action-roguelite built with HTML5 Canvas 2D and procedural Web Audio synthesis (`1280×720` landscape desktop web, Mable Desktop & GitHub Pages ready).

Instead of passive kiting, combat revolves around **spatial geometry, spring-tether momentum, and thermal overclock management**: you pilot an agile strike craft tethered by a plasma filament to an orbital **Helios Core**.

---

## Core Gameplay Loop

1. **Pulse Cannon (`Left-Click` / `Space` / `[F]` Auto-Fire)** — Directional bolts build **Reactor Heat (`0–100%`)**. When playing keyboard-only (or after mouse idle), smart **Auto-Target Assist** tracks the nearest hostile threat automatically.
2. **Surf the Overclock Zone (`40–84%` Heat)** — Maintaining Overclock supercharges fire rate (`+35%`), widens and intensifies the **Tether Beam** (`+65%` damage), and increases **Flux Shard** drops by **`1.5×`**.
3. **Phase Dash & Tether Whip (`Shift` / `Right-Click`)** — Snaps your craft forward with brief invulnerability while whipping the heavy Helios Core in a wide arc that clotheslines swarms and **vaporizes enemy projectiles** crossed by the filament.
4. **Anchor & Recall Core Slam (`E` / `Q` / `Middle-Click`)** — Lock the Core in place as a stationary plasma pylon to stretch a razor tripwire across enemy approach vectors, then yank it back at hypersonic speed to bowl through armored flanks in a **Core Slam**.
5. **Controlled Nova Vent (`R` / `V` at `≥65%` Heat)** — Releases stored thermal energy in a radial shockwave, converting vented heat into temporary **Aegis Shield** and avoiding the `2.0s` **100% Overheat Lockout**.

---

## Controls

| Input | Action |
|---|---|
| `WASD` / `Arrow Keys` | 8-directional thrust movement |
| `Mouse` *(or Auto-Aim)* | Aim Pulse Cannon |
| `Left-Click` / `Space` | Fire Pulse Cannon |
| `F` | Toggle Auto-Fire (eases off before the reactor goes critical; fire by hand to push past 84%) |
| `Shift` / `Right-Click` | Phase Dash & Tether Whip (vaporizes projectiles along tether) |
| `E` / `Q` / `Middle-Click` | Anchor Core / Recall Core Slam |
| `R` / `V` | Controlled Nova Vent (`≥65%` Heat, or `≥55%` with *Cryo-Vent*) |
| `1` / `2` / `3` | Select Hangar Chassis or Level-Up Tactical Module |
| `Esc` / `P` | Pause & Accessibility Options (Reduce Shake, Reduce Flash, Audio) |
| `M` | Toggle Mute |
| `Arrow Keys` + `Enter` | Navigate menus |

**Gamepad:** left stick moves, right stick aims and fires (or `RT`), `LB`/`LT`/`A` dash, `RB` anchor/recall, `X`/`Y` vent, `Start` pauses.

---

## Playable Chassis, Tactical Synergies & Threats

### Strike Chassis
- **Vanguard MK-IV** — Balanced hull (`100 HP`, `25 Shield`), `185px` tether, forgiving heat profile.
- **Scythe Frame** — High-speed tether assassin (`372` speed, `228px` razor tether, `+35%` Tether & Slam lethality).
- **Bastion Rig** *(Unlocks at Wave 3 or in the Solar Workshop)* — Heavy siege frame (`138 HP`, `45 Shield`, starts with `20 Shield`) whose anchored Core radiates a continuous **Solar Burn Aura**.
- **Meridian Relay** *(Unlocks at Wave 9 or in the Solar Workshop)* — Fires from the Helios Core instead of the ship, aiming at whatever is nearest the Core. Anchor it and it is a turret.

### Solar Pacts
After each boss, take one of two bargains for the rest of the run (such as *Glass Reactor*: +35% damage, 30% less hull) or repair 45 hull.

### Techniques
Eight interactions between ship, Core and enemies are left to discover; the Goals page hints at each. Spoilers are in `CHANGELOG.md`.

### 21 Tactical Modules Across 4 Trees
- **Tether Mastery:** *Razor Filament*, *Hypersonic Recall*, *Kinetic Harvester*, *Gravity Well*, *Storm Capacitor*, *Orbital Momentum*, **✦ Binary Star** *(Keystone)*
- **Thermal Reactor:** *Overclock Stabilizer*, **🌩 Plasma Arc** *(Keystone)*, **❄ Cryo-Vent** *(Keystone)*, *Slag Rounds*
- **Ballistics:** *Twin Emitter*, *High-Velocity Bolts*, *Ricochet Matrix*, *Prism Lens*, *Executioner Optics*
- **Hull & Mobility:** *Phase Capacitors*, *Aegis Charger*, *Nanite Repair*, *Flux Magnet*, *Reactive Plating*

### Hostile Archetypes & Sector Bosses
- **Swarmer Drone** — Fast pack hunters built to be clotheslined by wide tether sweeps.
- **Aegis Lancer** — Carries a `±70°` frontal energy shield blocking `75%` of frontal cannon bolts; anchor your Core behind them or Recall Slam through their flank.
- **Sniper Prism** — Paints a `1.1s` crimson laser sightline before firing a high-velocity rail bolt.
- **Leech Weaver** — Hunts and latches onto your Helios Core, siphoning Shield/Heat until shaken off by a **Recall Slam** or **Nova Vent**.
- **Volatile Splitter** — Fragments into 3 fast Micro-Shards if killed by cannon fire, but **Clean Severs** (`0` shards + `+50%` score & Flux) when destroyed by your Tether, Core Slam, or Nova Vent.
- **Sector Bosses** — **Eclipse Warden** (Wave 3 rotating dual-shield juggernaut), **Chrono Leviathan** (Wave 6 spear-fan, spiral-orb, and drone-pod titan) and **Umbra Weaver** (Wave 9; its veil stops bolts until your tether tears it), with Wave 7+ **Elite Escalation** (*Haste*, *Armored*, *Volatile*). In overdrive the Warden marks a lane before it lunges, and the Leviathan sweeps a beam that your **Helios Core blocks**. From Wave 7 every enemy also hits harder and moves faster each wave, so no run lasts forever.

---

## Architecture & Development

Built with deterministic, DOM-decoupled ES2023 simulation modules tested via Node's native test runner:

```text
├── index.html          # Local & GitHub Pages entry point (includes Mable local debug hook)
├── styles.css          # Responsive 16:9 stage & accessible overlay UI
├── src/
│   ├── math.js         # Vector math, segment-circle distance & spring-tether physics
│   ├── chassis.js      # Playable ship chassis definitions
│   ├── reactor.js      # Thermal zones, Overclock multipliers, Lockout & Nova Vent math
│   ├── enemies.js      # Enemy archetypes, directional shields & multi-phase Boss AI
│   ├── upgrades.js     # 21 tactical upgrades, Keystones & stat composition
│   ├── director.js     # FNV-1a + Mulberry32 seeded PRNG, Daily Seed & Wave Director
│   ├── contracts.js    # One-time goals and their rewards
│   ├── pacts.js        # Bargains offered after each boss
│   ├── storage.js      # Compact (<512B) resilient localStorage save & Solar Workshop
│   ├── game.js         # Deterministic simulation state machine
│   ├── audio.js        # Procedural Web Audio bus mixer, limiter & adaptive 124 BPM synth
│   ├── gamepad.js      # Standard-mapping controller input
│   ├── session.js      # Challenge links, shared results, tips & frame splitting
│   ├── training.js     # The one-minute lesson
│   ├── sectors.js      # Backdrop colours for each stretch of waves
│   ├── renderer.js     # 1280x720 gravity-warped grid, vector/glow visuals & canvas HUD
│   └── main.js         # Input controller, keyboard-navigable screen stack & Mable hooks
├── scripts/
│   ├── build.js        # Bundles dist/index.html and generates the offline sw.js
│   └── simulate.js     # Scripted pilots play whole runs to check balance
└── tests/              # Unit, integration, balance, build, and regression tests (node:test)
```

### Commands

```bash
# Run the full test suite
npm test

# Build self-contained single-file dist/index.html and the offline sw.js (commit both)
npm run build

# Balance check: how far each scripted pilot gets (runs per pilot, chassis)
npm run simulate -- 24 vanguard

# Play both games in a real browser at four sizes and report what looks broken (about 90 seconds)
npm install && npx playwright install chromium   # first time only
npm run playtest
npm run playtest -- --game lantern --size "phone upright" --seconds 10
```

`npm run playtest` writes `playtest-report/index.html`, with every screenshot and a list of problems: script errors, blank or frozen pictures, cut-off or squeezed text, and buttons that are off-screen, covered, overlapping or too small for a thumb. It exits 1 if it finds any. It skips ahead to the screens that take long play to reach: Helios's pact, and Lantern's night over, dawn and charm. Phones are emulated, and words drawn inside the game picture are not measured.

To play locally, serve the root directory with any static HTTP server (or open `dist/index.html` directly in any modern desktop browser).

---

## Run loop, phone play & playtesting (tester update, Lab report 253)

**Canonical build:** *Helios Tether by Scofather* — https://github.com/Scofather/helios-tether (other "Helios"/"Tether" games are unrelated).

- **Objective / failure:** survive escalating waves; bosses at Waves 3 and 6, Elite escalation Wave 7+. Hull reaching 0 ends the run → summary screen → one-tap **DEPLOY AGAIN**, or **SAME SEED** to retry the same waves. Ending a run from the pause menu keeps its score and cores. Target run length 5–10 minutes.
- **Between waves/runs:** level-up drafts 1 of 3 tactical modules; Solar Cores earned each run buy permanent Workshop calibrations.
- **Phone controls (landscape, no zoom/scroll):** left-thumb virtual joystick moves; cannon auto-aims and auto-fires on touch; right-thumb **DASH / ANCHOR / VENT** buttons; **❚❚** pauses. The stick centres wherever your thumb lands, the buttons light up when ready, and the cannon stops short of overheating. Hold **VENT** to keep charging past that, release to blast. No verb needs simultaneous precise input.
- **Training:** a one-minute, no-risk lesson on the title screen covers every move.
- **First run:** without training, a staged coach introduces one read at a time — move → tether positioning → second-body verbs → thermal overclock — then retires permanently.
- **Heat without numbers:** tether colour *and* thickness scale with heat, plus a screen-edge warning (gold in Overclock, pulsing red when critical) readable with sound muted.
- **Install on a phone:** open the site in Chrome → ⋮ → **Install app**. It runs full screen in landscape and works offline.
- **Interruptions:** switching tab or app pauses the run. If the page closes, **CONTINUE** picks it up at the start of that wave.
- **Contracts:** twelve one-time goals pay Solar Cores the moment you meet them.
- **Rerolls:** swap the three offered modules once per run, more with the Module Archive (`R`, or `X` on a gamepad).
- **Themed waves:** from Wave 4 an ordinary wave may be a Swarm Tide, Crossfire, Solar Wind or Flux Storm.
- **Chains:** quick successive tether kills raise your score up to 2×.
- **Daily and challenge seeds:** the title screen's seed button switches to the daily seed and shows your best for the day. `?seed=SOLAR-1234` in the link starts a challenge on that seed; **COPY RESULT** shares yours.
- **Performance:** 1280×720 canvas on touch devices, up to 1.5× on sharp desktop displays, particle cap 220, `100dvh` + `touch-action:none` for resize/orientation safety, Web Audio unlocks on first gesture (tap/click/key).
- **Feedback:** use the **PLAYTEST FEEDBACK** button on the title screen or the tester-suggestion issue template; triage log in `docs/tester-suggestions.md`. Cold-test protocol (3–5 new players, first 60s, no README) is in that doc — results not yet recorded, so phone clarity is improved but **not yet proven on a real device**.
