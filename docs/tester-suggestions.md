# Tester suggestions — Game Test Lab report 253 (VEX, 4.8/D)

Canonical project: Helios Tether by Scofather (Scofather/helios-tether, main). No-rebuild rule: small isolated updates, phone-fit/no-zoom preserved.

## Cold phone test protocol (not yet run — needs real players/device)
1. Give 3–5 new players the build on a phone, no README, landscape.
2. Record the first 60 seconds; note thumb occlusion, accidental inputs, pause/restart discovery.
3. Ask each: what do both bodies do? what does the tether do? why is overclocking risky?
4. Capture a 30-second phone video + screenshots for the next Lab review; file results via the tester-suggestion issue template.

## Triage
| Suggestion | Status |
|---|---|
| Staged first-run teach (move→tether→second body→heat) | Shipped: in-game coach + title how-to |
| Phone control audit / simplify simultaneous verbs | Shipped: touch joystick, auto-aim/auto-fire, DASH/ANCHOR/VENT/pause buttons |
| Heat readable without a number, muted-safe | Shipped: tether colour+thickness, screen-edge warning |
| Run loop exposed (objective/failure/length/escalation/retry) | Shipped: title screen + README |
| Low-end perf pass (canvas scaling, particle caps, audio unlock, resize) | Shipped in code (fixed 1280×720, cap 220, dvh, gesture unlock); device verification pending |
| Feedback/playtest-capture path | Shipped: title feedback button + issue template + this log |
| Name collision | Mitigated: "Helios Tether by Scofather" + canonical repo URL in README/meta |
| Second phone pass: menus that fit, larger HUD, button cooldowns, floating stick, no auto-fire lockout | Shipped; checked in an emulated phone browser, real-device check pending |
| Cold test with 3–5 players, screenshots/video | Later — requires real players and a real phone; cannot be done in code |
