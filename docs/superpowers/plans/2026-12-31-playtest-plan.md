# Playtest command: plan

**Goal:** `npm run playtest`, as in `../specs/2026-12-31-playtest-design.md`.

**Files**
- `scripts/playtest/checks.js`: pure rules. `findLayoutProblems(snapshot, { touch })`, `findPictureProblems(samples)`
- `scripts/playtest/probe.js`: runs in the page. `measureScreen(scope)`, `samplePicture(selector)`
- `scripts/playtest/games.js`: sizes, and each game's journey
- `scripts/playtest/report.js`: `renderReport(results)`, `groupProblems(results)`
- `scripts/playtest.js`: server, browser, options, exit code
- `tests/playtest.test.js`: rules and report, no browser

**Tasks**
- [x] Rules, test-first
- [x] Report, test-first (names from the page are escaped)
- [x] Probe, journeys and runner
- [x] Prove it catches a real bug: run it on the version before 05879cb
- [x] Prove it catches a frozen picture, a script error and a covered button by breaking a scratch copy
- [x] README, changelog, full test suite
