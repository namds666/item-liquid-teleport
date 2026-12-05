# Headless test harness

Runs the mod inside the official Mindustry server with a tiny helper mod
(`mod/`) that builds one small scenario per chrono block on the hosted map,
lets the game run 300 ticks, and prints `TEST <name> PASS|FAIL <details>`
per block plus a final `RESULT`.

Covered: mender, unloader, pusher (container and crafter targets), pusher-core-auto and unloader-core-auto (the Core auto flag links Serpulo and Erekir cores, not containers), liquid
unloader, liquid pusher, item converter, liquid converter (water to cryofluid, and the link hooks the liquid nodes read), accept-stack-unit (a unit dropping a stack on each item block must not throw), clear-links for the 4 nodes (Clear All Links also drops dead links; an uncleared twin must re-link when its target is rebuilt), liquid tiler, item tiler, repair
point, build tower (rebuilds a destroyed wall), build tower parallel (4 towers take 4 different queued plans of one builder), booster, buffer, debuffer,
core, outpost range levels (11 mine range upgrades: level, range, cost tier switch), chrono-hypno-upgrade (3 upgrades: level, channel, exact core cost). `api-types` is informational: it prints how Rhino resolves
field-vs-method names on each Building subclass.

`outpost`, `outpost-small` and `outpost-micro` are long tests: they are checked at tick 1500 (`RESULT-LONG`) because
drones spawn every 300 ticks and copper must reach the core. After that the
runner saves, stops, and reloads the save; tests with a `reload` callback run
again in the reloaded world (`RESULT-RELOAD`): the Outpost must keep its
levels and re-adopt its drones, and removing it must kill them.

`chrono-hypno` is a long test (checked at tick 1500): the block respawns its
Yuri from 25 silicon, Yuri converts an enemy wall, then an enemy fortress that
the test holds next to Yuri and then moves to a free tile beyond Yuri's 60 tile
range after the tether exists (the tether must not break on range), and the enemy core stays enemy. The target unit is a
fortress because `disarmEnemies` removes every other non-team unit each tick.
Its reload callback expects the block to keep its level and a living Yuri.

`chrono-hypno-big` places 4 Chrono Hypnos in a 2x2 square and expects one Big
Chrono Hypno whose Big Yuri converts two enemy walls together (one tether each).
The walls appear only after Big Yuri spawns at tick 900, because Yuri of the other
tests reach 60 tiles and would otherwise convert them or hold a tether.
`chrono-hypno-stack` puts two Yuri on one enemy wall and expects the conversion
in less than the 120 tick level 0 channel time (two Yuri take half of it).

`outpost-mega`, `outpost-quad` and `outpost-small-from-micro` place 4 Small Outposts / 4 Outposts / 4 Micro Outposts in a 2x2
square and expect the periodic merge check to replace them with one merged block
within 120 ticks; the merged block is then configured and upgraded once. The
Quad test also expects Mono helpers (`subCount()`), and the Small Outpost drone
count subtracts those helpers because they share the unit type. Drone counts
also exclude drones of other builds of the same block (the merge test's
`outpost-small` and the `outpost-small` test share a drone type), so the
`mining` and `carried` figures may include those other drones.

Add a test with `test(name, w, h, setup, check, poll?, opts?)` in
`mod/scripts/main.js`; the harness claims a free `w`x`h` area near the core
and passes its origin to the callbacks. `poll` runs every 15 ticks for
values that do not survive until the final check. `opts.long` moves the check
to tick 1500; `opts.reload(state)` returns `[{name, pass, info}]` after the
save/load round trip.

```bash
tools/harness/run.sh          # ~2 min, prints [HARNESS] lines and RESULT / RESULT-LONG / RESULT-RELOAD
```

Setup (one time): download `server-release.jar` for the game build you target
into `tools/server/` (ignored by git):

```bash
gh release download v159.7 -R Anuken/Mindustry -p server-release.jar -D tools/server
```

`run.sh` uses the OpenJDK bundled with Unity's Android module, or `$JAVA`.
The Steam game's JRE lacks `java.logging` and cannot run the server.
Full server output is in `tools/server/harness.log`.

## v8 field-vs-method rule (measured)

When a class has a public field and a method with the same name
(Building/Unit `maxHealth`, `health`, `team`, `x`, `y`, `timer`, `dead`,
`type`, `rotation`, ... and `Block.requirements`, `UnitType.hittable`,
`Floor.edge`), Rhino resolves the name to the **field**, so `b.maxHealth()`
throws. Read the field, or guard with `typeof x.name === "function"`.
Protected fields (`Building.timeScale`) still resolve to the method.
