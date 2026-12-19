# Peak Reflex

A 60-second, mouse-only skill check for event booths. A fan walks up, clicks once, plays three short drills, and gets one score and a place on the day's leaderboard.

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, Category 3 (Event Mini Game).

## The three drills

Each drill lasts 20 seconds and measures a skill competitive players actually train.

| Drill | What you do | What it measures |
|---|---|---|
| Flick | Click each target as it appears. Targets shrink and expire faster as the drill goes on. | Flick aim: reaction time and precision |
| Track | Keep the crosshair on a moving target. No clicking. | Smooth tracking |
| Snap call | Click the orange diamonds, never the blue shields. | Fast decisions under pressure |

The result screen shows the total, a tier from Ground Level to Orbit, and a breakdown per drill: hits and average reaction time, percentage of time on target, threats cleared and allies hit.

## Run it

No build step and no dependencies.

```
python -m http.server 8080
```

Then open `http://localhost:8080/`. Any static file server works. The game itself also opens by double-clicking `index.html`; use a local server when you want the second-screen leaderboard, because browsers do not reliably share storage between `file://` pages.

## Booth setup

1. Start a local server in this folder on the booth machine.
2. Open `http://localhost:8080/` on the player's screen.
3. Open the operator menu with `Ctrl+Shift+O`, or with five quick clicks in the top-left corner of the start screen.
4. Choose "Open leaderboard screen" and drag that window to the second monitor.
5. Choose "Toggle fullscreen" and close the menu.

Nothing leaves the machine. Scores live in the browser's local storage, so the booth needs no Wi-Fi, and the leaderboard window updates as soon as a player saves a score.

### Built for unattended, repeated play

- The start screen plays a silent demo of the three drills behind the menu, so people in line see how it works before their turn.
- One click starts a run. There is no sign-up and no tutorial; each drill opens with a three-second briefing.
- A run takes about 70 seconds including the briefings. The operator can set drills to 15, 20 or 30 seconds to match the length of the line.
- If a player walks away mid-run, the game returns to the start screen after 10 seconds. The result and tag screens time out after 30 seconds.
- Players save a three-letter tag with an on-screen keyboard, so no physical keyboard is required. A small blocklist replaces offensive tags with `???`.
- Threats and allies differ in shape as well as colour, so the Snap call drill does not depend on colour vision.
- The operator menu can export all scores as CSV, clear today's scores, or clear everything. Both clear actions need a second click.

## Scoring

All scoring rules are pure functions in [`src/scoring.js`](src/scoring.js).

- Flick: 100 base, up to 100 more for speed, 50 for a bullseye. A stray click costs 25.
- Track: 260 points per second on target, rising to 520 after four seconds of unbroken lock.
- Snap call: 120 base, up to 80 more for speed. Letting an ally pass earns 30. Hitting an ally costs 150.
- Consecutive hits build a combo worth 10% each, up to double points. A miss resets it.

Target positions come from a seeded generator, so a run can be reproduced from its seed.

## Tests

```
node --test
```

Ten unit tests cover the scoring rules, tiers, tag sanitising, ranking, day boundaries, CSV export and the generator.

For an automated end-to-end run, open `/?qa=bot&skill=0.6`. A scripted player completes all three drills, which exercises the whole loop from start screen to result. `skill` ranges from 0 to 1.

## Project layout

```
index.html        game window
board.html        second-screen leaderboard
styles.css        shared styles
src/scoring.js    scoring, tiers, ranking, CSV (pure, tested)
src/store.js      local storage and cross-window updates
src/audio.js      synthesized sound effects
src/game.js       game loop, the three drills, booth screens
src/board.js      leaderboard rendering
tests/            unit tests
```

## Known limits

- Tier thresholds were tuned against scripted players, not yet against a crowd of real ones. Expect to adjust them after the first playtest.
- The leaderboard is per browser profile. Two booth machines keep two separate boards.
- Sound needs one click before it can play, which is a browser rule; the click that starts a run covers it.

## Credits and licence

All code, visuals and sound are original to this project. There are no third-party libraries, fonts, images or audio files. The game takes no names, artwork or assets from any existing game.

MIT licence. See [LICENSE](LICENSE).
