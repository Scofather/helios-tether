# Helios Tether — Game Design Document

**Date:** 2026-12-27
**Platform:** Desktop Web (`1280x720` Landscape HTML5 Canvas, Keyboard + Mouse, Mable Desktop & GitHub Pages compatible)
**Genre:** Tactical Arena Action-Roguelite

---

## 1. Intent & Core Vision

Most top-down arena shooters reduce positioning to "walk backward in a circle while bullets auto-fire." **Helios Tether** makes **spatial geometry and momentum** the centerpiece of every second of combat.

You pilot an agile strike craft tethered by a high-energy plasma filament to a heavy orbital **Helios Core**. Every action feeds an interlocking **Thermal Reactor**:
- Firing your **Pulse Cannon** builds **Reactor Heat (0–100%)**.
- Maintaining **40–84% Heat (Overclock Zone)** supercharges fire rate, widens and intensifies the **Tether Beam** linking your ship and Core, and increases **Flux** drops by 50%.
- **Phase Dashing (`Shift` / `Right-Click`)** snaps your ship across the arena, whipping the heavy Core in a momentum arc that clotheslines swarms and vaporizes enemy projectiles crossed during the dash window.
- **Anchoring / Recalling (`E` / `Q` / `Middle-Click`)** plants the Core in place as a stationary turret/beacon so you can stretch the razor tether across enemy approach vectors—or yank the Core back through armored flanks in a high-impact **Core Slam**.
- **Controlled Nova Vent (`R` or `Space` at ≥65% Heat)** converts stored heat into a radial knockback shockwave and temporary **Aegis Shield**, whereas letting Heat reach **100% uncontrolled** triggers a **2.0s Overheat Lockout**.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Interlocking Core Loop:** Cannon → Heat → Overclocked Tether/Slam → Controlled Nova Vent → Shield/Reset. No button exists in isolation.
- **Tactical Enemy Variety:** Enemies force geometric solutions (flanking frontal shields with an anchored tether, dashing perpendicular to sniper rail telegraphs, recalling the Core to shake off leeches, severing splitters cleanly so they don't fragment).
- **Build-Crafting Depth:** 3 distinct playable ship chassis, 18 mid-run tactical upgrade modules across 4 synergy trees (including game-changing Keystones like *Binary Star*, *Cryo-Vent*, *Plasma Arc*, and *Gravity Well*), and persistent Workshop meta-progression.
- **Zero-Friction Portability:** Zero external runtime dependencies, procedural Web Audio synth/SFX, instant startup, full Mable Desktop Platform compliance (`1280x720`, keyboard + mouse + keyboard-only auto-aim assist, `round_end`, `localStorage`, `mable-leaderboard`, `mable-debug.js`), and clean GitHub Pages hosting.

### Non-Goals
- Multiplayer networking or custom external leaderboards (Mable handles online leaderboards natively via `mable-leaderboard` + `round_end`).
- External image/audio asset bloat; all visuals are high-contrast procedural vector/glow geometry and all audio is synthesized via Web Audio API.

### Anti-Goals (Failure Conditions Even If Technically Working)
- **Passive kiting optimal strategy:** If firing the cannon from max range beats using the Tether, Anchor, Slam, and Overclock band, tuning has failed. Frontal-shielded Lancers, Leech Weavers, and Overclock Flux multipliers enforce active tether play.
- **Unfair unreadable hits:** Every high-damage threat (Sniper rail, Boss beams/charges, Reactor 85%+ critical heat) must have unmistakable visual + audio telegraphing before impact.
- **External `<a>` links inside the game view:** Forbidden by Mable platform rules (`linksLeaveGame`).

---

## 3. Approaches Considered

1. **Monolithic Single-Script Canvas Game**
   - *Pros:* Fast initial prototype, single file.
   - *Cons:* Impossible to unit-test physics, reactor math, directional shield geometry, and upgrade synergies cleanly via TDD; fragile to maintain.
2. **Heavy Bundler + Framework (Vite + Phaser/PixiJS + TypeScript)**
   - *Pros:* Built-in scene graph.
   - *Cons:* Requires `npm install` outside sandbox, adds megabytes of bundle weight for vector/particle rendering that native Canvas 2D handles at 60+ FPS, complicates single-file Mable HTML check.
3. **Zero-Dependency Modular ES Modules + Deterministic Simulation Core + Lightweight Node Single-File Bundler (Chosen)**
   - *Pros:* Pure ES modules (`src/*.js`) run natively in modern browsers during local dev, run directly under Node 26's built-in `node --test` for millisecond TDD cycles without DOM mocks, and compile via a 50-line Node script (`scripts/build.js`) into a self-contained `dist/index.html` for Mable `check_game` alongside root `index.html` for GitHub Pages.

---

## 4. Detailed Gameplay Systems

### 4.1 Arena & Controls (`1280x720` Logical Coordinates)
- **Movement:** `WASD` or `Arrow Keys` (8-directional normalized acceleration with snappy damping).
- **Aim & Primary Fire:** Mouse cursor aims; `Left-Click` (or hold) fires Pulse Cannon. Toggle `F` enables Auto-Fire. If no mouse movement has occurred or player uses keyboard-only, smart **Auto-Target Assist** aims toward the highest-priority threat in range so keyboard-only play (and Mable's automated playtest) works seamlessly.
- **Phase Dash (`Shift` or `Right-Click`):** 0.22s burst velocity + brief ship invulnerability (i-frames); imparts whip impulse to the Tether and enables **Projectile Vaporization** along the tether line during the dash window. Cooldown: `2.4s` base.
- **Anchor / Recall (`E` or `Q`):**
  - *Orbiting → Anchored:* Locks Core at its current arena position; Core emits a local pulse field and stretches the Tether up to `maxAnchorSpan` (`460px`). Exceeding `maxAnchorSpan` auto-triggers Recall.
  - *Anchored → Recall:* Launches Core back to the ship at high speed (`920 px/s`), dealing heavy **Core Slam** damage + stun/knockback to every enemy along its return path.
- **Controlled Nova Vent (`R` or `Space` during gameplay when Heat ≥ 65%):** Consumes current Heat (resetting to `15%`), emits a `210px` radial blast dealing damage scaled by vented heat, pushes enemies back, and grants `+18` temporary **Aegis Shield** (capped at max shield).
- **Pause / Mute:** `Escape` or `P` toggles Pause / Upgrade Inspector; `M` toggles audio mute. `Enter` or `Space` starts/restarts from Title and Game Over screens.

### 4.2 Thermal Reactor Mechanics
- **Cold (`0–39%`):** `1.0x` fire rate, `1.0x` tether damage, `1.0x` Flux value. Passive cooling: `14%/s` after `0.45s` without firing.
- **Overclock (`40–84%`):** `1.35x` fire rate, `1.65x` tether & slam damage, tether beam radius widens (`6px → 11px`), enemies drop `1.5x` Flux value.
- **Critical (`85–99%`):** `1.5x` fire rate, `2.0x` tether & slam damage, thermal warning audio/HUD pulse.
- **Overheat Lockout (`100%`):** Triggered if cannon fire pushes Heat to `100%`. Locks cannon and Controlled Vent for `2.0s` while force-cooling back to `25%`, and slows ship movement by `20%`.

### 4.3 Playable Ship Chassis
1. **Vanguard MK-IV** *(Unlocked Initially)* — `100 HP`, `25 Max Shield`, Speed `310`, Tether Length `185px`, balanced heat generation (`4.5%` per shot).
2. **Scythe Frame** *(Unlocked Initially)* — `80 HP`, `20 Max Shield`, Speed `365`, Dash Cooldown `1.75s` (2 charges with Keystone), Tether Length `225px`, `+35%` Tether & Slam damage.
3. **Bastion Rig** *(Unlocks at Wave 3 reached or 40 Solar Cores in Workshop)* — `135 HP`, `45 Max Shield` (starts with `20 Shield`), Speed `275`, Anchored Core radiates a `115px` **Solar Burn Aura** dealing continuous AoE damage.

### 4.4 Enemy Archetypes & Bosses
1. **Swarmer (`swarmer`):** Fast (`175 px/s`), low HP (`26`), rushes ship in packs. Ideal tether clothesline fodder.
2. **Aegis Lancer (`lancer`):** Medium speed (`115 px/s`), `68 HP`, carries a frontal energy shield covering a `±70°` forward arc that reduces incoming frontal Pulse Cannon damage by `75%`. Tether Sever, Core Slam, Nova Vent, and flanking shots bypass the shield (`100%+` damage).
3. **Sniper Prism (`sniper`):** Orbits at `360–460px` range, `48 HP`. Stops to charge a visible crimson sightline for `1.1s` before firing a fast (`780 px/s`) rail bolt.
4. **Leech Weaver (`leech`):** Targets the **Helios Core** (`52 HP`). When within `36px` of the Core, latches on—draining `4 Shield/s` (or adding `+8% Heat/s`) until shaken off by **Recall Slam**, **Nova Vent**, or destroyed.
5. **Volatile Splitter (`splitter`):** Heavy crystal (`82 HP`). If destroyed by Pulse Cannon bolts, splits into `3` fast **Micro-Shards** (`18 HP` each). If destroyed by **Tether Sever**, **Core Slam**, or **Nova Vent** (*Clean Sever*), vaporizes cleanly with `+50%` bonus score & Flux!
6. **Sector Bosses (Every 3rd Wave):**
   - **Wave 3 — *Eclipse Warden*:** `850 HP`, rotating twin orbital shield arcs, alternating radial plasma volleys and telegraphed lunge dashes.
   - **Wave 6 — *Chrono Leviathan*:** `1550 HP`, sweeping arena laser telegraph + summon pods + overdrive phase below 45% HP.
   - **Waves 7+ — *Endless Eclipse Escalation*:** Scaling Elite modifiers (*Haste*, *Armored*, *Volatile*) and recurring scaled Warden/Leviathan encounters for leaderboard mastery.

### 4.5 Mid-Run Tactical Upgrades (18 Modules) & Meta Workshop
- **Tether Tree:** *Razor Filament* (+30% tether dmg & width), *Hypersonic Recall* (+45% Core Slam dmg & speed), *Kinetic Harvester* (vaporizing projectiles with Dash-Tether grants +6 Shield & -0.4s Dash CD), *Gravity Well* (Anchored Core pulls enemies inward), *Binary Star* [Keystone] (spawns an orbiting secondary mini-core that deals contact damage).
- **Thermal Tree:** *Overclock Stabilizer* (widens Overclock to 30–90% & +25% Overclock bonus), *Plasma Arc* [Keystone] (while Overclocked, Tether zaps nearby enemies every 0.45s), *Cryo-Vent* [Keystone] (Nova Vent freezes enemies for 1.8s), *Slag Rounds* (shots above 70% Heat pierce 1 target and apply Burn).
- **Ballistics Tree:** *TwinEmitter* (+1 angled cannon projectile), *High-Velocity Bolts* (+35% projectile speed & +20% cannon dmg), *Ricochet Matrix* (bolts bounce once toward nearby enemies), *Executioner Optics* (+40% damage to bosses & enemies below 35% HP).
- **Hull & Mobility Tree:** *Phase Capacitors* (-25% Dash CD & +60px dash burst), *Aegis Charger* (clearing a wave or Controlled Vent grants +12 Shield & +15 Max Shield), *Nanite Repair* (heal 20 HP immediately + 6 HP per wave), *Flux Magnet* (+65% pickup radius & +20% Flux gain), *Reactive Plating* (taking hull damage triggers a free mini-knockback pulse, 6s CD).
- **Persistent Meta-Workshop (`localStorage` key `"mable:helios-tether"`):** Earn **Solar Cores** each run based on waves cleared & score; spend them on permanent ranks of *Reinforced Hull*, *Thermal Heatsink*, *Shield Capacitor*, and *Flux Extractor*, or unlock *Bastion Rig*.

### 4.6 Platform & Integration Requirements
- **Mable Debug Runtime:** Local `mable-debug.js` loaded first in `<head>` with `data-mable-local-debug`; exposes `window.__MABLE_TUNING__` for live speed/heat/damage tuning.
- **Mable Leaderboard & Round Lifecycle:** `#mable-leaderboard` JSON (`{"v":1,"better":"higher","unit":"points"}`) and guarded `round_end` `postMessage` sent once per run upon entering `gameover`.
- **Save Budget:** JSON payload under `"mable:helios-tether"` stays strictly `< 512 bytes` (well below Mable's `1 KiB` per-key cap), gracefully tolerating missing/blocked `localStorage`.
