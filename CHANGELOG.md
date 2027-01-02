# Changelog
## Lantern: the village
- Every lost moth has a name, a home and something to remember. Five houses, one for each land, grow as their three moths come home.
- A freed moth is home at once, even if you are caught afterwards. Moths already rescued have moved in.
- Bringing home all three from a land earns its lantern. The five look different and play the same.

## Helios Transit 1.0 (new, in `transit/`)
- Plan a mission between any two planets, with up to four gravity assists, and fly it.
- Finds launch dates, compares routes, and shows the fuel need of every departure date on a map you can drag.
- Two views: the whole Solar System, and a head-up display from the ship.
- Five real missions to fly, with the real flyby distances beside the calculated ones.
- Links that reopen a mission, and a poster to save.
- The build now stops if a module uses a name the bundle would lose.
## Lantern, next
- The Snow Pines have their own job: keep three campfires lit against the wind. The more that burn, the faster the moon crosses. Ignored, it crawls but never stops. The Long Night is unchanged.
- The Lotus Marsh has its own job: see a paper boat across, once a watch. It moves by your light, its own lamp carries it on for a moment after, and crawlers drag it back. When it lands, the watch is over.
- The Paper City has its own job: light the windows of eight houses. Crawlers put them out. A lantern left beside a house burns it, which costs a wing and a window for good. Its houses now stand along a street instead of in two clumps.
- The Inkwell has its own job: burn through the ink seal and drop to the next level, three times. The seal spits as it burns, and your light is smaller on each level until the bottom.
## Lantern 1.1
- Fire: a lantern left beside grass, trees or houses sets them alight. Fire gives light, burns monsters and careless moths, spreads, and leaves ash you see at dawn.
- Lost moths: one hides in the dark each watch. Hold light on it for a moment and it flies home with you, and onto the title screen.
- Tonight's omen: a daily Long Night with one of five twists, its own best score and a result to copy.
- The folding screen shows the moths you brought home from each land, and a leaf if you once saved it without burning anything.
- Sound was far too quiet, and some of it too low for a phone speaker. Every sound was measured and raised.
- The first night is a little gentler.
## Lantern 1.0 (new game, in `lantern/`)
- A separate game built on the same idea of a weapon on a string: the lantern you tow is also all you can see by.
- Five nights in five paper lands, seven ink monsters, five bosses, twelve charms and an endless Long Night.
- After a review: light is scarce enough to matter, ink runs faster in the dark, a lantern left alone stops luring after six seconds, a closed page can return to its watch, and the night follows a resized screen.
- Controls: hold and push to fly with a stick that appears under your thumb, tap anywhere for the lantern, practise on the first night, choose drag steering or left-handed buttons in Settings.
- Helios Tether is unchanged and stays at its own address.
## Unreleased
### Added
- Training: a one-minute lesson that teaches each move by having you do it. Nothing can hurt you and it leaves a saved run alone. Offered on the title screen for your first runs, and always under How to Play.
- Each new enemy type introduces itself once, with how to beat it.
- From the third run on, the summary sometimes hints at a technique you have not found.
### Fixed
- Enemies stand out against every backdrop: contrast is now at least 3:1, where red Swarmers had dropped to 1.8.
- On phones, How to Play and the full-screen button are big enough for a thumb, and the pause button no longer covers the message to turn your phone.
- Lantern: on an upright phone, hints sit above the lantern button instead of running under its edge.

## 1.5.0
### Added
- Solar Pacts: after each boss, choose one of two lasting bargains, each with a gain and a cost, or repair 45 hull. Seven pacts; active ones are listed in the pause menu.
- Each stretch between bosses has its own backdrop.
- Devices that cannot keep up in a fight drop the glow effects automatically.

## 1.4.0
### Added
- Eight techniques, found by experimenting and logged under Goals. None needs a new button:
  - Refraction: bolts through your anchored Core split.
  - Discharge: an anchored Core soaks up enemy fire and releases it on recall.
  - Solar Loop: a full circle flown around the anchored Core scorches everything inside.
  - Billiards: slammed enemies, or their wreckage, fly into others.
  - Supernova: venting at 90% heat or more is far bigger.
  - Friendly Fire: sniper rails hurt other enemies.
  - Shatter: slamming a frozen enemy doubles the damage and spreads the ice.
  - Flashover: Nova Vent sets off burning enemies.
- Three modules built on them: Prism Lens, Storm Capacitor and Orbital Momentum.
### Fixed
- Buttons pressed during the short freeze after a big hit were lost. They now take effect as it ends.
### Changed
- Touch: VENT goes off when released. Hold it to keep firing past the auto-fire limit.
- An anchored Core now blocks enemy shots.
- Contracts moved to the Goals page, next to Techniques.
- Seeds offer different modules, since there are now 21.

## 1.3.0
### Added
- Twelve contracts: one-time goals that pay Solar Cores as you meet them, on their own title-screen page with career totals.
- Meridian Relay, a fourth ship that fires from its Core, so an anchored Core is a turret. Reach Wave 9 or buy it in the Workshop.
- Module rerolls: one per run, plus one per rank of the new Module Archive.
- Core Forge in the Workshop: tether and slam damage.
- Themed waves from Wave 4: Swarm Tide, Crossfire, Solar Wind and Flux Storm.
### Changed
- Solar Core payouts now grow with the square root of score. One strong run used to pay about 850 cores, more than the whole Workshop cost. Cores already earned are kept.
- Seeds produce different waves from Wave 4 on.

## 1.2.0
### Added
- Install to a phone's home screen: full-screen landscape app that also plays offline. In the browser, ⛶ on the title screen goes full screen.
- Continue an interrupted run from the start of its wave (up to three times per wave). Launching a new run instead pays out the old one.
- Umbra Weaver, the Wave 9 boss: a veil that only the tether or a slam can tear, rings with one opening, and a pull toward it.
- Tether chains: tether, slam and arc kills within 2.6s of each other add 10% score per link, up to double.
- On Mable, runs use the host's round calls and the summary screen shows its leaderboard.
- Vibration on touch devices, with a switch in the pause menu.
### Changed
- New art for every enemy, a painted backdrop, glow, and a trail behind the tether.
- Module drafts are seeded per level, so existing seeds offer different cards than before.

## 1.1.0
### Balance
- From Wave 7 enemies hit harder and move faster each wave. Before this, simulated skilled runs never ended; now they last roughly 6–9 minutes. Waves 1–6 keep their numbers.
- Eclipse Warden shows its lunge lane for 0.5s first, then charges faster, on every second overdrive volley.
- Chrono Leviathan gains the sweeping beam from the design doc. The Helios Core blocks it.
- Auto-fire (touch and `F`) eases off at the top of Overclock. On touch it used to lock the reactor every few seconds.
- Bosses no longer spawn under the HUD or on top of the player.
- `npm run simulate` plays full runs with scripted pilots.
### Added
- Gamepad support and arrow-key menus.
- Daily best, challenge links (`?seed=`), same-seed retry and a copyable result.
- Sounds for sniper charge, boss attacks, critical heat and new waves; four-phrase music; music on/off.
- Tips on the summary screen that match what killed you.
### Fixed
- Runs pause when the tab or window loses focus.
- Mashing Space or DASH no longer picks a module or skips the summary by accident.
- Ending a run from the pause menu banks its score and Solar Cores instead of discarding them.
- Touch: menus fit a phone screen, HUD text is about twice as large, buttons show cooldowns, and the ship no longer drifts after a level-up.
- Touching a hybrid laptop's screen once no longer disables the mouse for the session.
- Speed is the same on 30, 60 and 144 Hz displays.
- Sharper canvas on large and high-density desktop displays; the first visit follows the system reduced-motion setting.
### Build
- Rebuilt `dist/index.html`, which was missing the touch controls, coach and heat warning.
- Feedback link shows only on GitHub Pages, so embedded builds have no external links.
- Tests run in CI, including a check that `dist/` is up to date.
## Tester update (Lab report 253)
- Touch controls: left-thumb joystick, auto-aim/auto-fire, DASH/ANCHOR/VENT/pause buttons; no-zoom/no-scroll phone fit (dvh, touch-action).
- Staged first-run coach (move → tether → second body → heat), title how-to + run-loop summary.
- Heat redundant cues: tether thickness scales with heat; gold/red screen-edge warning (muted-safe).
- Playtest feedback button, issue template, triage log with cold-test protocol.
