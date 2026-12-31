# Playtest command: design

**Why.** The tests and scripted pilots check rules and balance, but nothing automated looks at the screen. Bugs such as menu cards squashed on an upright phone (05879cb) reach players.

**What.** `npm run playtest` opens Helios Tether and Lantern in a real browser at four sizes (desktop, small laptop, phone upright, phone sideways). It goes through the menus, plays for about 30 seconds, pauses, resumes and ends the run. It writes `playtest-report/index.html` with every screenshot and a plain list of problems, and exits 1 if there are any.

**It reports**
- script errors, failed requests, and steps it could not complete
- a blank picture, one that freezes during play, or a game that keeps moving while paused
- text cut off, spilling out of its box, or squeezed into a very narrow column, or behind a button
- buttons off-screen, covered or overlapping
- on phones, touch targets under 44px

**Goals.** Fixed checks: free, no API key, the same rules every run. Games stay dependency-free.

**Non-goals.** It never changes or publishes the games. It does not judge taste or balance. Emulated phones do not replace the real-device check. No vision model yet.

**Approaches**
- *Browser script with measured checks* (picked): says exactly what is wrong and by how much.
- *Screenshot comparison*: both games animate and use randomness, so nearly every run would differ.
- *Vision model on screenshots*: costs money and varies between runs. Could be added later as a second opinion.

**Calls made while building**
- Plain JavaScript, to match the repo.
- Playwright is the only development dependency. `npm test` does not need it.
- The 44px limit is the size the games' own phone styles already use.
- Helios's pact and Lantern's night over, dawn and charm take minutes of good play. The playtest sets up the moment just before, through the hooks the games already expose, and the game opens the screen itself.
- Not added to CI: a full run takes minutes and is for reading, not gating.
