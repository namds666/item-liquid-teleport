---
name: feel-direction
description: >-
  Item Liquid Teleport's brief for the game-feel-director: this Mindustry
  mod's pillars, lens checks, evidence, gates, crew, routing and limits.
  Loaded by the game-feel-director agent after game-feel-craft. Also load
  before any change to effects, timing, beams, sounds or shake in scripts/, or
  when the user says "feel review", "game feel", "it feels slow", "juice".
---

# Feel brief

## Project

- Game: Item Liquid Teleport, a Mindustry JS mod (Chrono blocks, Outpost family, Yuri units). Behavior and effects live in `scripts/*.js`.
- Engine: Mindustry v8 (build 159.7 harness target, `minGameVersion` 146), Rhino JS. 60 ticks per second; timings in code are ticks.
- Platform: desktop only, mouse and keys. No haptics.

## Pillars

- Shared pillars and evidence rules: `.claude/directors-common.md`.
- The Outpost family stays vanilla-balanced. Its feel must match vanilla drone bases. (owner 2026-10-27: director-setup)  [outpost-vanilla-feel]

## Lenses

- Instant: a player action (link tap, config, build order) must answer in the same or next tick. Batch and scan timers: `APPLY_RELOAD` (`chrono-boost-rules.js`), 5-tick link batches (unloader, pusher), `IDLE_SCAN_INTERVAL` (`chrono-build-tower.js`), `TILE_INTERVAL` (tilers).  [action-answer-delay]
- Instant: a "spot too small, repick" check that compares group size to beam count loops every tick when the fallback group is smaller by design; key the repick on a stored `want` changing instead (`outpost.js` pickSpot).  [spot-repick-loop]
- Instant: a rate-limited rescan whose timer resets in the same tick the target changes delays the next scan a full interval after arrival; set the timer to ready when the target changes (`outpost.js` beamTimer vs pickSpot).  [rescan-timer-delay]
- Layered: each block action shows a beam, effect or bar change. Effects: `lib.newEffect` (`scripts/lib.js`) and `Fx.*` uses in `scripts/chrono-*.js`, `hypno-yuri.js`, `outpost.js`.  [action-feedback-layer]
- Layered: an `Fx`/`lib.newEffect` spawn inside `drawConfigure` or `draw` runs per render frame and only while selected, so its rate scales with FPS. Feel spawns belong in `updateTile`, gated on the real transfer flag.  [fx-spawn-in-draw]
- Proportional: effect size and intensity follow the action size (one link vs 2000 links, 1x1 vs merged 2x2 blocks).  [effect-size-scale]
- Proportional: `Fx.spawn` and `Fx.placeBlock` are Pal.accent build cues shown on every placement; reusing them for a rare payoff (Yuri conversion) makes it read like placing a conveyor.  [payoff-fx-reuse]
- Readable: the player sees which target a beam or tether hits (Yuri tether, repair beam, build tower beams).  [beam-target-read]
- Muted: many Chrono blocks run at once with global range; effects must not flood the screen.  [effect-screen-flood]
- Muted: a pulse effect whose lifetime is longer than the pulse interval never clears. Compare `Fx.*` lifetime (healBlockFull 20, spawn 30, placeBlock 16 ticks, Mindustry v146 Fx.java) with the block reload before judging cadence.  [pulse-lifetime-overlap]
- Settle: a `moveToSpeed(target, c, smooth, speed)` approach whose `c` equals the hysteresis exit radius only decays toward it, so the `approaching` flag may never clear and the drone creeps. Aim at least 1 tile inside the exit radius, clamped at 0 (`outpost.js` spot hold).  [drone-settle-creep]
- Screen size: effect sizes in world units; 8 world units = 1 tile.  [effect-world-units]
- Data: timing and size values are constants at the top of each script.  [feel-constant-home]

## Evidence

- Code only. No in-game frames or video: read the constants and draw code, and give findings as `scripts/<file>.js CONSTANT = value`.  [evidence-code-only]
- Headless numbers: `tools/harness/run.sh` output (`tools/server/harness.log`) shows build, convert and delivery ticks per test; the main loop runs it, the director reads the latest log.  [harness-log-read]
- The harness `TEST booster` trace (`t60:…ts1.00,t120:…ts2.80`) is the measured first-apply time of Chrono booster/buffer/debuffer; read it before judging `APPLY_RELOAD`.  [boost-first-apply]
- Before citing `tools/server/harness.log` for an uncommitted edit, compare the script mtime (`stat -f %Sm -t %H:%M:%S`) with the log's first `[HARNESS] world loaded` time; a log older than the edit proves nothing about it.  [harness-log-stale]
- The harness has no test that opens `addDropdown` or `addResourceGrid`, so its PASS says nothing about a menu change; judge a menu change with a LOOK or a PROOF GAP capture  [config-menu-harness-blind]

## Gates

- Read `tools/server/harness.log` lines with `[HARNESS] TEST` and `RESULT`.

## Crew

- `art-director` for effect color and look.
- No `audio-director` or `animator` in this repo.

## Routing

| Finding | Owner |
| --- | --- |
| Timing, interval, effect size constant | main loop: the block script in `scripts/` |
| Effect color or sprite look | `art-director` |
| Harness proof for a timing change | main loop: `tools/harness/mod/scripts/main.js` |

## Writes

`references/lessons.md`, `references/sources.md`. The ledger `.claude/feel-ledger.md` is the main loop's.

## Never

- Never edit `scripts/`, `sprites/`, `bundles/`, `mod.hjson` or `tools/`.
- Never run `git commit`, `git push` or `tools/harness/run.sh`.
