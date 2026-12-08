# Dawn Pitch 3D

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/ardikusuma25/mf-dawn-pitch-3d/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/ardikusuma25/mf-dawn-pitch-3d/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete seven-a-side soccer game in real 3D, played at sunrise: Dawn in orange against Dusk in blue on a striped, fully marked pitch, under floodlights, in front of a crowd that jumps when a goal goes in. Three.js is vendored locally (`game/vendor/three.min.js`); every texture and sound is drawn in code, so the game makes no network request and plays offline from its own files.

You steer the Dawn player nearest the ball (a yellow ring marks him, and control passes as play moves): **WASD / arrows** run, **Shift** sprints, **X or click** passes — the ball slides along the ground and a bright passing lane flashes to the receiver — and **holding Space** charges a shot with a visible power meter; a full-power shot visibly rises over the keeper. Sprinting and pressing burn stamina, and tired legs press a step late, for you and for the AI alike. The AI presses the carrier in twos, its team-mates run into space, its carrier passes under pressure and telegraphs his shots, and both keepers track the ball across the mouth and dive at what they can reach.

A match is two halves of two minutes shown as a 90-minute clock: kick-off, goals with a banner and a roaring crowd, half time with ends swapped, and a full-time result screen. Throw-ins, corners and goal kicks restart play where they should. All sound — whistle, boot, crowd — is synthesised with WebAudio; there are no audio files.

The systems on show, all of them live in every match:

- **7v7 football** — two full seven-a-side teams, formations, throw-ins, corners and goal kicks.
- **Two-man press** — the two nearest defenders close the carrier together; tired legs arrive a step late.
- **Through-balls** — passes are led into the receiver's run, down a passing lane that flashes bright.
- **Charged rising shots** — hold to charge, with a power meter on the HUD panel and a bar over the shooter's head; a full-power shot visibly rises, and its flight is drawn as a trail of ghost balls.
- **Stamina** — sprinting and pressing burn the bar; recovery is slower than the burn.
- **Diving keepers** — both keepers track the ball across the mouth and dive at what they can reach.
- **Live match statistics** — shots, shots on target, possession, completed passes and saves counted as they happen in a strip at the top right, and a full statistics panel for both teams at full time.
- **Three difficulties** — Casual, Pro and Legend on the title menu (keys 1/2/3 or a click); they scale only the AI's pace, pressing and keeper reactions, and Pro is the original match, multiplier 1.0.
- **Match-event ticker** — goals, saves, half time and full time announced in a line along the bottom as they happen.

The source is split one job per file under `game/js/`: `pitch.js` builds the world, `players.js` the footballers, `ball.js` the ball, `ai.js` every decision, `input.js` the controls, `audio.js` the sounds, `hud.js` the display, `trail.js` the shot trail, `stats.js` the pure match-statistics ledger, `logic.js` the pure rules (seeded RNG, formations, the clock, pass choice — unit-tested in `tests/`), and `game.js` runs the match. Run it locally with `node serve.ts`, hand it in with `node main.ts`. For screenshots and tests the game accepts `?seed=N` (a fixed match), `?speed=N` (a hurried clock) and `?shot=kickoff|press|goal|fulltime` (one staged still scene).
