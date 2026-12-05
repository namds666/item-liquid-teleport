const TAG = "[HARNESS]";
const TEAM = Team.sharded;
const ENEMY = Team.crux;
const SETUP_TICK = 30;
const FINAL_TICK = 330;
const LONG_TICK = 1500;
const RELOAD_TICK = 120;
const TS = Vars.tilesize;

let ticks = -1;
let phase = 0;
let saved = false;
let claimed = [];
let tests = [];

function log(s) { Log.info(TAG + " " + s); }
function maxHp(b) { return typeof b.maxHealth === "function" ? b.maxHealth() : b.maxHealth; }
function modBlock(name) { return Vars.content.block("item-liquid-teleport-" + name); }
function intSeq(values) { let s = new IntSeq(values.length); for (let i = 0; i < values.length; i++) s.add(values[i]); return s; }
function jint(v) { return new java.lang.Integer(v); }
function num(obj, name) { let v = obj[name]; return typeof v === "function" ? v.call(obj) : v; }

function tileFree(t) {
    return t != null && t.build == null && t.block() == Blocks.air && !t.floor().isLiquid && !t.floor().isDeep();
}

function areaFree(x0, y0, w, h) {
    for (let y = y0 - 1; y <= y0 + h; y++)
        for (let x = x0 - 1; x <= x0 + w; x++)
            if (!tileFree(Vars.world.tile(x, y))) return false;
    for (let i = 0; i < claimed.length; i++) {
        let c = claimed[i], m = 3;
        if (x0 < c.x + c.w + m && x0 + w + m > c.x && y0 < c.y + c.h + m && y0 + h + m > c.y) return false;
    }
    return true;
}

function claimArea(w, h) {
    const core = TEAM.core();
    if (core == null) return null;
    const cx = core.tile.x, cy = core.tile.y;
    for (let r = 6; r < 160; r++) {
        for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
                if (Math.abs(dx) != r && Math.abs(dy) != r) continue;
                if (areaFree(cx + dx, cy + dy, w, h)) {
                    let a = { x: cx + dx, y: cy + dy, w: w, h: h };
                    claimed.push(a);
                    return a;
                }
            }
        }
    }
    return null;
}

function place(block, x, y, team) {
    const t = Vars.world.tile(x, y);
    if (t == null) throw "no tile at " + x + "," + y;
    t.setBlock(block, team || TEAM, 0);
    const b = t.build;
    if (b == null || b.block != block) throw "failed to place " + block.name + " at " + x + "," + y + " got " + (b == null ? "null" : b.block.name);
    return b;
}

function spawn(type, team, tx, ty) {
    let u = type.spawn(team, tx * TS, ty * TS);
    if (u == null) throw "spawn failed";
    return u;
}

function squareTiles(cx, cy, radius) {
    let out = [];
    for (let dy = -radius; dy <= radius; dy++)
        for (let dx = -radius; dx <= radius; dx++) {
            if (dx == 0 && dy == 0) continue;
            let t = Vars.world.tile(cx + dx, cy + dy);
            if (t != null) out.push(t);
        }
    return out;
}

function test(name, w, h, setup, check, poll, opts) {
    opts = opts || {};
    tests.push({ name: name, w: w, h: h, setup: setup, check: check, poll: poll, track: opts.track, reload: opts.reload, long: !!opts.long, state: {}, area: null, error: null });
}

// The map's enemy core spawns gammas whose bullets kill small drones; Unit.disarmed is recomputed from statuses every tick, so the flag alone does nothing.
function disarmEnemies() {
    Groups.unit.each(cons(u => {
        if (u.team == TEAM) return;
        if (u.type != UnitTypes.fortress) { u.remove(); return; }
        u.apply(StatusEffects.disarmed, 120);
    }));
}

// Runs every tick until the save starts writing (SaveWriteEvent), so reload checks compare against the state that was
// written: the server keeps ticking for a few seconds after `save`, and a drone spawned then is not in the file.
function trackAll() {
    for (let i = 0; i < tests.length; i++) {
        let t = tests[i];
        if (t.error != null || !t.track) continue;
        try { t.track(t.area, t.state); } catch (e) { log("track " + t.name + " ERROR " + e); }
    }
}

function pollAll() {
    for (let i = 0; i < tests.length; i++) {
        let t = tests[i];
        if (t.error != null || !t.poll || ticks >= (t.long ? LONG_TICK : FINAL_TICK)) continue;
        try { t.poll(t.area, t.state); } catch (e) { log("poll " + t.name + " ERROR " + e); }
    }
}

// ── Tests ───────────────────────────────────────────────────────────────

test("mender", 18, 2, (a, s) => {
    s.mender = place(modBlock("chrono-mender"), a.x, a.y);
    let blocks = [Blocks.copperWall, Blocks.conveyor, Blocks.sorter, Blocks.duo, Blocks.container];
    s.targets = [];
    for (let i = 0; i < blocks.length; i++) {
        let b = place(blocks[i], a.x + 3 + i * 3, a.y);
        b.health = maxHp(b) * 0.1;
        s.targets.push(b);
    }
}, (a, s) => {
    let healed = 0, info = [];
    for (let i = 0; i < s.targets.length; i++) {
        let b = s.targets[i];
        if (!b.damaged()) healed++;
        info.push(b.block.name + "=" + Math.round(b.health) + "/" + maxHp(b));
    }
    return { pass: healed == s.targets.length, info: info.join(" ") };
});

test("unloader", 8, 3, (a, s) => {
    s.vault = place(Blocks.vault, a.x + 1, a.y + 1);
    s.vault.items.add(Items.copper, 500);
    s.unl = place(modBlock("chrono-unloader"), a.x + 4, a.y);
    s.sink = place(Blocks.container, a.x + 5, a.y);
    s.unl.configured(null, Items.copper);
    s.unl.configured(null, jint(s.vault.pos()));
}, (a, s) => {
    let got = s.sink.items.get(Items.copper), left = s.vault.items.get(Items.copper);
    return { pass: got > 0 && left < 500, info: "sink=" + got + " vault=" + left + " links=" + s.unl.getLinks().size };
});

// Auto steal ON: own-team buildings are skipped; every other team is a source. Toggle OFF drops the other-team links.
test("unloader-steal", 12, 3, (a, s) => {
    s.own = place(Blocks.vault, a.x + 1, a.y + 1);
    s.own.items.add(Items.copper, 500);
    s.unl = place(modBlock("chrono-unloader"), a.x + 4, a.y);
    s.sink = place(Blocks.container, a.x + 5, a.y);
    s.enemy = place(Blocks.vault, a.x + 9, a.y + 1, ENEMY);
    s.enemy.items.add(Items.copper, 500);
    let cfg = new IntSeq(10);
    [Items.copper.id, 0, 0, 0, 0, 0, 0, 0, 1, 0].forEach(v => cfg.add(v));
    s.unl.configured(null, cfg);
    s.unl.onConfigureBuildTapped(s.own);
    s.unl.onConfigureBuildTapped(s.enemy);
    let has = b => { let p = jint(b.pos()); return s.unl.getLinks().contains(boolf(i => i == p)); };
    s.tapOwn = has(s.own); s.tapEnemy = has(s.enemy);
}, (a, s) => {
    let has = b => { let p = jint(b.pos()); return s.unl.getLinks().contains(boolf(i => i == p)); };
    let got = s.sink.items.get(Items.copper), own = s.own.items.get(Items.copper), enemy = s.enemy.items.get(Items.copper);
    s.unl.setAutoSteal(false);
    let dropped = !has(s.enemy);
    return { pass: !s.tapOwn && s.tapEnemy && got > 0 && own == 500 && enemy < 500 && dropped,
             info: "tapOwn=" + s.tapOwn + " tapEnemy=" + s.tapEnemy + " sink=" + got + " own=" + own + " enemy=" + enemy + " droppedOnOff=" + dropped };
});

test("pusher", 7, 2, (a, s) => {
    s.pusher = place(modBlock("chrono-pusher"), a.x, a.y);
    s.pusher.items.add(Items.copper, 200);
    s.target = place(Blocks.container, a.x + 4, a.y);
    s.pusher.configured(null, jint(s.target.pos()));
}, (a, s) => {
    let got = s.target.items.get(Items.copper);
    return { pass: got > 0, info: "target=" + got + " pusher=" + s.pusher.items.get(Items.copper) + " links=" + s.pusher.getLink().size };
});

test("pusher-crafter", 7, 2, (a, s) => {
    s.pusher = place(modBlock("chrono-pusher"), a.x, a.y);
    s.pusher.items.add(Items.coal, 100);
    s.press = place(Blocks.graphitePress, a.x + 4, a.y);
    s.pusher.configured(null, jint(s.press.pos()));
}, (a, s) => {
    let got = s.press.items.get(Items.coal) + s.press.items.get(Items.graphite) * 2;
    return { pass: got > 0, info: "press.coal=" + s.press.items.get(Items.coal) + " graphite=" + s.press.items.get(Items.graphite) + " pusher.coal=" + s.pusher.items.get(Items.coal) + " links=" + s.pusher.getLink().size };
});

// Core auto flag links every own core, Serpulo and Erekir alike, and nothing else.
test("pusher-core-auto", 9, 5, (a, s) => {
    s.bastion = place(Blocks.coreBastion, a.x + 2, a.y + 2);
    s.box = place(Blocks.container, a.x + 7, a.y);
    s.pusher = place(modBlock("chrono-pusher"), a.x + 7, a.y + 3);
    s.pusher.setAutoFlagsFromArray([false, false, false, false, false, false, false, true]);
}, (a, s) => {
    let links = s.pusher.getLink(), has = b => links.contains(boolf(i => i == b.pos()));
    let shard = has(TEAM.core()), bastion = has(s.bastion), box = has(s.box);
    return { pass: shard && bastion && !box, info: "shard=" + shard + " bastion=" + bastion + " container=" + box + " links=" + links.size };
});

test("unloader-core-auto", 4, 2, (a, s) => {
    s.unl = place(modBlock("chrono-unloader"), a.x, a.y);
    s.unl.configured(null, Items.copper);
    s.unl.setAutoFlagsFromArray([false, false, false, false, false, false, false, false, true]);
}, (a, s) => {
    let links = s.unl.getLinks(), core = TEAM.core();
    let has = links.contains(boolf(i => i == core.pos()));
    return { pass: has, info: "core=" + has + " links=" + links.size };
});

test("api-types", 12, 2, (a, s) => {
    let objs = {
        wall: place(Blocks.copperWall, a.x, a.y),
        container: place(Blocks.container, a.x + 2, a.y),
        press: place(Blocks.graphitePress, a.x + 5, a.y),
        conveyor: place(Blocks.conveyor, a.x + 8, a.y),
        duo: place(Blocks.duo, a.x + 10, a.y),
        core: TEAM.core(),
        mender: place(modBlock("chrono-mender"), a.x + 12, a.y),
        unit: spawn(UnitTypes.dagger, TEAM, a.x + 6, a.y + 3)
    };
    let names = ["team", "x", "y", "health", "maxHealth", "dead", "timer", "timeScale", "hitTime", "id", "rotation", "type"];
    s.bad = [];
    for (let k in objs) {
        let o = objs[k], parts = [];
        for (let i = 0; i < names.length; i++) {
            let v; try { v = o[names[i]]; } catch (e) { v = "ERR"; }
            let ty = typeof v;
            if (v != null && ty === "object" && !(v instanceof Team)) ty = "" + v.getClass().getSimpleName();
            parts.push(names[i] + ":" + ty);
            if (ty === "function") s.bad.push(k + "." + names[i]);
        }
        log("TYPES " + k + "(" + o.getClass().getSimpleName() + ") " + parts.join(" "));
    }
}, (a, s) => {
    return { pass: true, info: "field reads resolving to a function: " + (s.bad.length == 0 ? "none" : s.bad.join(",")) };
});

test("liquid-unloader", 8, 3, (a, s) => {
    s.src = place(Blocks.liquidSource, a.x, a.y);
    s.src.configured(null, Liquids.water);
    s.unl = place(modBlock("chrono-liquid-unloader"), a.x + 3, a.y);
    s.sink = place(Blocks.liquidTank, a.x + 5, a.y + 1);
    s.unl.configured(null, Liquids.water);
    s.unl.configured(null, jint(s.src.pos()));
}, (a, s) => {
    let got = s.sink.liquids.get(Liquids.water);
    return { pass: got > 0.1, info: "tank=" + got.toFixed(1) + " src=" + s.src.liquids.get(Liquids.water).toFixed(1) + " links=" + s.unl.getLinks().size };
});

test("liquid-unloader-steal", 10, 3, (a, s) => {
    s.own = place(Blocks.liquidSource, a.x, a.y);
    s.own.configured(null, Liquids.water);
    s.unl = place(modBlock("chrono-liquid-unloader"), a.x + 3, a.y);
    s.sink = place(Blocks.liquidTank, a.x + 5, a.y + 1);
    s.enemy = place(Blocks.liquidSource, a.x + 8, a.y, ENEMY);
    s.enemy.configured(null, Liquids.water);
    let cfg = new IntSeq(10);
    [Liquids.water.id, 0, 0, 0, 0, 0, 0, 0, 1, 0].forEach(v => cfg.add(v));
    s.unl.configured(null, cfg);
    s.unl.onConfigureBuildTapped(s.own);
    s.unl.onConfigureBuildTapped(s.enemy);
    let has = b => { let p = jint(b.pos()); return s.unl.getLinks().contains(boolf(i => i == p)); };
    s.tapOwn = has(s.own); s.tapEnemy = has(s.enemy);
}, (a, s) => {
    let has = b => { let p = jint(b.pos()); return s.unl.getLinks().contains(boolf(i => i == p)); };
    let got = s.sink.liquids.get(Liquids.water);
    s.unl.setAutoSteal(false);
    let dropped = !has(s.enemy);
    return { pass: !s.tapOwn && s.tapEnemy && got > 0.1 && dropped,
             info: "tapOwn=" + s.tapOwn + " tapEnemy=" + s.tapEnemy + " tank=" + got.toFixed(1) + " droppedOnOff=" + dropped };
});

test("liquid-pusher", 7, 2, (a, s) => {
    s.pusher = place(modBlock("chrono-liquid-pusher"), a.x, a.y);
    s.pusher.liquids.add(Liquids.water, 5000);
    s.target = place(Blocks.wave, a.x + 4, a.y);
    s.pusher.configured(null, Liquids.water);
    s.pusher.configured(null, jint(s.target.pos()));
}, (a, s) => {
    let got = s.target.liquids.get(Liquids.water);
    return { pass: got > 0.1, info: "wave=" + got.toFixed(1) + " pusher=" + s.pusher.liquids.get(Liquids.water).toFixed(1) + " links=" + s.pusher.getLinks().size };
});

test("item-converter", 6, 2, (a, s) => {
    s.power = place(Blocks.powerSource, a.x, a.y);
    s.conv = place(modBlock("chrono-item-converter"), a.x + 1, a.y);
    s.sink = place(Blocks.container, a.x + 3, a.y);
    s.conv.configured(null, intSeq([Items.copper.id, Items.graphite.id, 8]));
    s.conv.items.add(Items.copper, 100);
}, (a, s) => {
    let copper = s.conv.items.get(Items.copper);
    let graphite = s.conv.items.get(Items.graphite) + s.sink.items.get(Items.graphite);
    return { pass: copper < 100 && graphite > 0, info: "copper=" + copper + " graphite=" + graphite + " eff=" + s.conv.efficiency + " power=" + s.conv.power.status.toFixed(2) };
});

// A unit dragging items over a block calls acceptStack(item, amount, unit) every frame (OverlayRenderer.drawTop).
test("accept-stack-unit", 30, 3, (a, s) => {
    const names = ["chrono-item-converter", "chrono-item-tiler", "chrono-pusher", "chrono-unloader", "chrono-booster", "chrono-buffer", "chrono-debuffer"];
    s.unit = spawn(UnitTypes.poly, TEAM, a.x, a.y + 2);
    s.results = [];
    let x = a.x;
    for (let i = 0; i < names.length; i++) {
        let block = modBlock(names[i]);
        let b = place(block, x + Math.floor((block.size - 1) / 2), a.y);
        x += block.size + 1;
        if (names[i] == "chrono-item-converter") b.configured(null, intSeq([Items.copper.id, Items.graphite.id, 8]));
        try { s.results.push(names[i] + "=" + b.acceptStack(Items.copper, 10, s.unit)); }
        catch (e) { s.results.push(names[i] + " ERROR " + e); }
    }
}, (a, s) => {
    let ok = s.results.every(r => r.indexOf("ERROR") < 0) && s.results[0] == "chrono-item-converter=10";
    return { pass: ok, info: s.results.join(" ") };
});

// Clear All Links must also forget dead links: a target rebuilt on a cleared node's old tile must not re-link.
// Each node gets a twin that is not cleared, which must re-link (proves the rebuild path ran).
function clearLinksTest(cfg) {
    test("clear-links-" + cfg.name, 6, 5, (a, s) => {
        s.rows = [];
        for (let r = 0; r < 2; r++) {
            let y = a.y + r * 3;
            let node = place(modBlock(cfg.block), a.x, y);
            cfg.prime(node);
            let tx = a.x + 3, ty = y;
            let target = place(cfg.target, tx, ty);
            if (cfg.primeTarget) cfg.primeTarget(target);
            node.configured(null, jint(target.pos()));
            s.rows.push({ node: node, tx: tx, ty: ty, clear: r == 0, before: cfg.links(node).size });
        }
    }, (a, s) => {
        let info = s.rows.map(r => (r.clear ? "cleared" : "kept") + ":before=" + r.before + ",dead=" + r.dead + ",after=" + cfg.links(r.node).size).join(" ");
        let pass = s.rows.every(r => r.before == 1 && r.dead == 0) && cfg.links(s.rows[0].node).size == 0 && cfg.links(s.rows[1].node).size == 1;
        return { pass: pass, info: info };
    }, (a, s) => {
        let t = ticks - SETUP_TICK;
        if (t == 45) s.rows.forEach(r => Vars.world.tile(r.tx, r.ty).setAir());
        if (t == 90) s.rows.forEach(r => { r.dead = cfg.links(r.node).size; if (r.clear) r.node.configured(null, java.lang.Boolean.FALSE); });
        if (t == 135) s.rows.forEach(r => {
            let b = place(cfg.target, r.tx, r.ty);
            if (cfg.primeTarget) cfg.primeTarget(b);
            Events.fire(new BlockBuildEndEvent(b.tile, null, TEAM, false, null));
        });
    });
}
clearLinksTest({ name: "pusher", block: "chrono-pusher", target: Blocks.container,
    prime: n => n.items.add(Items.copper, 200), links: n => n.getLink() });
clearLinksTest({ name: "unloader", block: "chrono-unloader", target: Blocks.container,
    prime: n => n.configured(null, Items.copper), primeTarget: b => b.items.add(Items.copper, 500), links: n => n.getLinks() });
clearLinksTest({ name: "liquid-pusher", block: "chrono-liquid-pusher", target: Blocks.liquidContainer,
    prime: n => { n.liquids.add(Liquids.water, 5000); n.configured(null, Liquids.water); }, links: n => n.getLinks() });
clearLinksTest({ name: "liquid-unloader", block: "chrono-liquid-unloader", target: Blocks.liquidSource,
    prime: n => n.configured(null, Liquids.water), primeTarget: b => b.configured(null, Liquids.water), links: n => n.getLinks() });

test("liquid-converter", 6, 2, (a, s) => {
    s.power = place(Blocks.powerSource, a.x, a.y);
    s.src = place(Blocks.liquidSource, a.x, a.y + 1);
    s.src.configured(null, Liquids.water);
    s.conv = place(modBlock("chrono-liquid-converter"), a.x + 1, a.y);
    s.sink = place(Blocks.liquidContainer, a.x + 3, a.y);
    s.conv.configured(null, intSeq([Liquids.water.id, Liquids.cryofluid.id, 8]));
}, (a, s) => {
    let cryo = s.conv.liquids.get(Liquids.cryofluid) + s.sink.liquids.get(Liquids.cryofluid);
    let outCryo = s.conv.chronoOutputsLiquid(Liquids.cryofluid), outWater = s.conv.chronoOutputsLiquid(Liquids.water) || s.conv.block.outputsLiquid;
    let inWater = s.conv.acceptLiquid(null, Liquids.water), inCryo = s.conv.acceptLiquid(null, Liquids.cryofluid);
    return { pass: cryo > 1 && s.sink.liquids.get(Liquids.cryofluid) >= 600 && outCryo && !outWater && inWater && !inCryo,
             info: "cryo=" + Math.round(cryo) + " sink=" + Math.round(s.sink.liquids.get(Liquids.cryofluid)) + " water=" + Math.round(s.conv.liquids.get(Liquids.water))
                 + " outs(cryo,water)=" + outCryo + "," + outWater + " ins(water,cryo)=" + inWater + "," + inCryo + " power=" + s.conv.power.status.toFixed(2) + " use=" + Math.round(s.conv.recipePowerUse() * 60) };
});

test("liquid-tiler", 5, 5, (a, s) => {
    s.tiler = place(modBlock("chrono-liquid-tiler"), a.x + 2, a.y + 2);
    s.tiler.configured(null, intSeq([Liquids.water.id, 1]));
    s.tiler.liquids.add(Liquids.water, 10);
}, (a, s) => {
    let tiles = squareTiles(a.x + 2, a.y + 2, 1), painted = 0;
    for (let i = 0; i < tiles.length; i++) if (tiles[i].floor() == Blocks.water) painted++;
    return { pass: painted == tiles.length, info: "painted=" + painted + "/" + tiles.length + " water=" + s.tiler.liquids.get(Liquids.water).toFixed(1) };
});

test("item-tiler", 5, 5, (a, s) => {
    s.tiler = place(modBlock("chrono-item-tiler"), a.x + 2, a.y + 2);
    s.tiler.configured(null, intSeq([Items.copper.id, 1, 0, Blocks.oreCopper.id]));
    s.tiler.items.add(Items.copper, 10);
}, (a, s) => {
    let tiles = squareTiles(a.x + 2, a.y + 2, 1), painted = 0;
    for (let i = 0; i < tiles.length; i++) if (tiles[i].overlay() == Blocks.oreCopper) painted++;
    return { pass: painted == tiles.length, info: "painted=" + painted + "/" + tiles.length + " copper=" + s.tiler.items.get(Items.copper) };
});

test("repair-point", 4, 1, (a, s) => {
    s.power = place(Blocks.powerSource, a.x, a.y);
    s.rp = place(modBlock("chrono-repair-point"), a.x + 1, a.y);
    s.unit = spawn(UnitTypes.dagger, TEAM, a.x + 3, a.y);
    s.unit.health = maxHp(s.unit) * 0.1;
}, (a, s) => {
    let hp = s.unit.health, max = maxHp(s.unit);
    return { pass: s.unit.isValid() && hp > max * 0.9, info: "unit=" + Math.round(hp) + "/" + max + " eff=" + s.rp.efficiency + " target=" + (s.rp.target != null) };
});

test("build-tower", 6, 1, (a, s) => {
    s.power = place(Blocks.powerSource, a.x, a.y);
    s.tower = place(modBlock("chrono-build-tower"), a.x + 1, a.y);
    s.tx = a.x + 4; s.ty = a.y;
    s.wall = place(Blocks.copperWall, s.tx, s.ty);
    s.wall.kill();
    s.sawGone = false;
}, (a, s) => {
    let b = Vars.world.tile(s.tx, s.ty).build;
    let name = b == null ? "null" : b.block.name;
    let prog = b != null && b.block instanceof ConstructBlock ? " progress=" + num(b, "progress").toFixed(2) : "";
    return { pass: s.sawGone && b != null && b.block == Blocks.copperWall && b != s.wall,
             info: "tile=" + name + prog + " sawGone=" + s.sawGone + " plans=" + TEAM.data().plans.size + " eff=" + s.tower.efficiency };
}, (a, s) => {
    let b = Vars.world.tile(s.tx, s.ty).build;
    if (b == null || b != s.wall) s.sawGone = true;
});

// 4 towers and one builder with 4 queued Impact Reactors: each tower must take a different plan, not copy the builder's current one.
test("build-tower-parallel", 9, 10, (a, s) => {
    s.towers = [];
    for (let i = 0; i < 4; i++) s.towers.push(place(modBlock("chrono-build-tower"), a.x + i, a.y));
    const core = TEAM.core();
    const req = Blocks.impactReactor.requirements;
    for (let i = 0; i < req.length; i++) core.items.add(req[i].item, req[i].amount * 6);
    s.builder = spawn(UnitTypes.alpha, TEAM, a.x + 5, a.y);
    s.spots = [];
    for (let i = 0; i < 4; i++) {
        let x = a.x + 2 + (i % 2) * 4, y = a.y + 3 + Math.floor(i / 2) * 4;
        s.spots.push({ x: x, y: y });
        s.builder.addBuild(new Packages.mindustry.entities.units.BuildPlan(x, y, 0, Blocks.impactReactor));
    }
    s.maxDistinct = 0;
}, (a, s) => {
    let built = s.spots.filter(p => { let b = Vars.world.build(p.x, p.y); return b != null && b.block == Blocks.impactReactor; }).length;
    return { pass: built == 4 && s.maxDistinct >= 2, info: "built=" + built + "/4 maxDistinct=" + s.maxDistinct };
}, null, { track: (a, s) => {
    let seen = {};
    let distinct = 0;
    for (let i = 0; i < s.towers.length; i++) {
        let p = num(s.towers[i], "unit").buildPlan();
        if (p == null || seen[p.x + "," + p.y]) continue;
        seen[p.x + "," + p.y] = true;
        distinct++;
    }
    s.maxDistinct = Math.max(s.maxDistinct, distinct);
} });

test("booster", 6, 5, (a, s) => {
    s.power = place(Blocks.powerSource, a.x, a.y);
    s.booster = place(modBlock("chrono-booster"), a.x + 1, a.y);
    s.press = place(Blocks.graphitePress, a.x + 3, a.y);
    s.booster.items.add(Items.phaseFabric, 5);
    s.booster.items.add(Items.silicon, 5);
    s.booster.items.add(Items.copper, 3);
    s.maxTs = 0; s.trace = [];
    s.ref = place(Blocks.graphitePress, a.x + 3, a.y + 3);
    s.ref.applyBoost(2.5, 100000);
}, (a, s) => {
    let ts = num(s.press, "timeScale");
    return { pass: s.maxTs > 1.01, info: "press.timeScale=" + ts.toFixed(2) + " max=" + s.maxTs.toFixed(2) + " refApplyBoost=" + num(s.ref, "timeScale").toFixed(2)
        + " eff=" + s.booster.efficiency + " boost=" + s.booster.realBoost().toFixed(2) + " range=" + s.booster.realRange().toFixed(0) + " dst=" + s.booster.dst(s.press).toFixed(0) + " trace=" + s.trace.join(",") };
}, (a, s) => {
    let ts = num(s.press, "timeScale");
    if (ts > s.maxTs) s.maxTs = ts;
    if (ticks % 60 == 0) s.trace.push("t" + ticks + ":h" + s.booster.heat.toFixed(2) + "/c" + s.booster.charge.toFixed(0) + "/ts" + ts.toFixed(2));
});

test("buffer", 4, 1, (a, s) => {
    s.power = place(Blocks.powerSource, a.x, a.y);
    s.buffer = place(modBlock("chrono-buffer"), a.x + 1, a.y);
    s.buffer.items.add(Items.phaseFabric, 5);
    s.buffer.items.add(Items.silicon, 5);
    s.buffer.items.add(Items.copper, 3);
    s.unit = spawn(UnitTypes.dagger, TEAM, a.x + 3, a.y);
}, (a, s) => {
    let has = s.unit.hasEffect(StatusEffects.overdrive);
    let conductive = Vars.content.statusEffect("item-liquid-teleport-chrono-conductive");
    return { pass: has, info: "overdrive=" + has + " conductive=" + (conductive != null && s.unit.hasEffect(conductive)) + " eff=" + s.buffer.efficiency + " dst=" + Math.round(s.buffer.dst(s.unit)) };
});

test("debuffer", 4, 1, (a, s) => {
    s.power = place(Blocks.powerSource, a.x, a.y);
    s.debuffer = place(modBlock("chrono-debuffer"), a.x + 1, a.y);
    s.debuffer.items.add(Items.phaseFabric, 5);
    s.debuffer.items.add(Items.silicon, 5);
    s.enemy = spawn(UnitTypes.fortress, ENEMY, a.x + 3, a.y);
    s.enemy.apply(StatusEffects.disarmed, 120);
    s.maxStatuses = 0;
    s.effects = [StatusEffects.wet, StatusEffects.burning, StatusEffects.tarred, StatusEffects.freezing, StatusEffects.electrified, StatusEffects.shocked, StatusEffects.corroded, StatusEffects.melting, StatusEffects.sapped];
}, (a, s) => {
    return { pass: s.maxStatuses >= 4, info: "maxStatuses=" + s.maxStatuses + "/" + s.effects.length + " alive=" + s.enemy.isValid() + " eff=" + s.debuffer.efficiency };
}, (a, s) => {
    if (!s.enemy.isValid()) return;
    let count = 0;
    for (let i = 0; i < s.effects.length; i++) if (s.enemy.hasEffect(s.effects[i])) count++;
    if (count > s.maxStatuses) s.maxStatuses = count;
});

test("core", 1, 1, (a, s) => {
    s.before = TEAM.cores().size;
    s.core = place(modBlock("chrono-core"), a.x, a.y);
}, (a, s) => {
    let now = TEAM.cores().size;
    return { pass: now == s.before + 1 && s.core.isValid(), info: "cores " + s.before + "->" + now };
});

// ── Long tests: checked at LONG_TICK, then again after save/stop/load ────

// Quad Outposts deploy Mono helpers of the Small Outpost drone type; those are subtracted so the
// Small Outpost test only sees its own drones.
function quadSubs() {
    let n = 0;
    Groups.build.each(cons(b => { if (b.team == TEAM && b.block.name == "item-liquid-teleport-outpost-quad") n += b.subCount(); }));
    return n;
}

// Drones of other team builds of the owner's block, so tests sharing a drone type stay independent.
function otherDrones(owner) {
    let n = 0;
    Groups.build.each(cons(b => { if (b.team == TEAM && b.block == owner.block && b != owner) n += b.unitCount(); }));
    return n;
}

function drones(unitName, owner) {
    let out = { alive: 0, mining: 0, carried: 0 };
    Groups.unit.each(cons(u => {
        if (u.type.name != "item-liquid-teleport-" + unitName || u.team != TEAM || u.dead) return;
        out.alive++;
        out.carried += u.stack.amount;
        if (u.mineTile != null) out.mining++;
    }));
    if (unitName == "outpost-small-drone") out.alive -= quadSubs();
    if (owner != null) out.alive -= otherDrones(owner);
    return out;
}

// cfg: { name, unitName, size, offset, cap, minUnits, titanium, silicon, thorium, graphite, copper, lead }
// Upgrades applied: cap L1, mine L1+L2, tier L1, drop L1, beam L1 -> levels "1,0,2,0,1,0,1,1".
// The tier upgrade costs copper, so the delivery baseline is taken after the upgrades.
function outpostTest(cfg) {
    const name = cfg.name;
    test(name, cfg.size + 2, cfg.size + 2, (a, s) => {
        s.outpost = place(modBlock(name), a.x + cfg.offset, a.y + cfg.offset);
        const core = TEAM.core();
        core.items.add(Items.titanium, 500);
        core.items.add(Items.silicon, 500);
        core.items.add(Items.thorium, 500);
        core.items.add(Items.graphite, 500);
        core.items.add(Items.copper, 500);
        core.items.add(Items.lead, 500);
        s.ti0 = core.items.get(Items.titanium);
        s.si0 = core.items.get(Items.silicon);
        s.th0 = core.items.get(Items.thorium);
        s.gr0 = core.items.get(Items.graphite);
        s.cu0 = core.items.get(Items.copper);
        s.pb0 = core.items.get(Items.lead);
        s.outpost.configured(null, Items.copper);
        s.outpost.configured(null, jint(0));
        s.outpost.configured(null, jint(2));
        s.outpost.configured(null, jint(2));
        s.outpost.configured(null, jint(4));
        s.spent = core.items.get(Items.titanium) == s.ti0 - cfg.titanium && core.items.get(Items.silicon) == s.si0 - cfg.silicon
            && core.items.get(Items.thorium) == s.th0 - cfg.thorium && core.items.get(Items.graphite) == s.gr0 - cfg.graphite
            && core.items.get(Items.copper) == s.cu0 - cfg.copper && core.items.get(Items.lead) == s.pb0 - cfg.lead;
        s.outpost.configured(null, jint(6));
        s.outpost.configured(null, jint(7));
        s.maxBeams = 0;
        s.copper0 = core.items.get(Items.copper);
        s.pos = s.outpost.pos();
        s.levels = () => [0, 1, 2, 3, 4, 5, 6, 7].map(p => s.outpost.levelOf(p)).join(",");
        log(name + " hasCopperOre=" + Vars.indexer.hasOre(Items.copper) + " levels=" + s.levels() + " cap=" + s.outpost.unitCap() + " enemyCores=" + ENEMY.cores().size
            + " titanium=" + s.ti0 + "->" + core.items.get(Items.titanium) + " copper=" + s.cu0 + "->" + core.items.get(Items.copper) + " lead=" + s.pb0 + "->" + core.items.get(Items.lead) + " spent=" + s.spent);
    }, (a, s) => {
        const core = TEAM.core(), d = drones(cfg.unitName, s.outpost);
        const delivered = core.items.get(Items.copper) - s.copper0;
        const spawned = s.outpost.unitCount() >= cfg.minUnits && s.outpost.unitCount() == d.alive;
        const upgraded = s.levels() == "1,0,2,0,1,0,1,1" && s.outpost.unitCap() == cfg.cap && s.spent;
        s.units = s.outpost.unitCount();
        return { pass: spawned && upgraded && delivered > 0 && s.maxBeams >= 2,
                 info: "units=" + s.units + "/" + s.outpost.unitCap() + " drones=" + d.alive + " mining=" + d.mining + " carried=" + d.carried
                    + " delivered=" + delivered + " levels=" + s.levels() + " upgraded=" + upgraded + " maxBeams=" + s.maxBeams };
    }, (a, s) => {
        Groups.unit.each(cons(u => {
            if (u.type.name != "item-liquid-teleport-" + cfg.unitName || u.team != TEAM || u.dead) return;
            const c = u.controller();
            if (c != null && typeof c.activeBeams == "function") s.maxBeams = Math.max(s.maxBeams, c.activeBeams());
        }));
        if (ticks % 300 == 0) {
            let d = drones(cfg.unitName, s.outpost), enemies = "";
            Groups.unit.each(cons(u => { if (u.team != TEAM && !u.dead) enemies += u.type.name + "@" + Math.round(u.x / TS) + "," + Math.round(u.y / TS) + (u.disarmed ? "(disarmed)" : "") + " "; }));
            log(name + " t" + ticks + " units=" + s.outpost.unitCount() + " mining=" + d.mining + " carried=" + d.carried + " delivered=" + (TEAM.core().items.get(Items.copper) - s.copper0)
                + " timeScale=" + s.outpost.timeScale + " delta=" + Time.delta + " eff=" + s.outpost.efficiency + " enemies=[" + enemies.trim() + "] wave=" + Vars.state.wave + " wavetime=" + Math.round(Vars.state.wavetime));
        }
    }, { long: true, track: (a, s) => { s.units = s.outpost.unitCount(); }, reload: (s) => {
        const build = Vars.world.build(s.pos);
        if (build == null || build.block.name != "item-liquid-teleport-" + name) return [{ name: "reload", pass: false, info: "build=" + build }];
        const d = drones(cfg.unitName, build);
        const levelsOk = [0, 1, 2, 3, 4, 5, 6, 7].map(p => build.levelOf(p)).join(",") == "1,0,2,0,1,0,1,1" && build.selectedItem() == Items.copper;
        const adopted = build.unitCount() == s.units && d.alive == s.units;
        const reload = { name: "reload", pass: levelsOk && adopted && d.mining > 0,
            info: "levelsOk=" + levelsOk + " units=" + build.unitCount() + "/" + s.units + " drones=" + d.alive + " mining=" + d.mining };
        build.tile.remove();
        const after = drones(cfg.unitName, build);
        return [reload, { name: "remove", pass: after.alive == 0, info: "dronesAlive=" + after.alive }];
    } });
}

// cfg: { name, part, unitName, subUnit?, cap }
// Places 4 parts in a 2x2 square; the periodic merge check must turn them into one merged block,
// which is then configured to mine copper and upgraded once on the unit cap path (levels "1,0,0,0,0").
function mergeTest(cfg) {
    const name = cfg.name;
    const partSize = modBlock(cfg.part).size;
    const megaSize = partSize * 2;
    test(cfg.label || name, megaSize + 2, megaSize + 2, (a, s) => {
        const part = modBlock(cfg.part);
        const off = Math.floor((partSize - 1) / 2) + 1;
        s.x0 = a.x + off; s.y0 = a.y + off;
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) place(part, s.x0 + i * partSize, s.y0 + j * partSize);
        s.origin = Vars.world.tile(s.x0 + 1, s.y0 + 1);
        const core = TEAM.core();
        core.items.add(Items.titanium, 3000);
        core.items.add(Items.silicon, 3000);
        s.copper0 = core.items.get(Items.copper);
        s.configured = false;
        s.mega = () => { const b = Vars.world.build(s.x0 + 1, s.y0 + 1); return b != null && b.block.name == "item-liquid-teleport-" + name ? b : null; };
        log(name + " parts placed at " + s.x0 + "," + s.y0 + " size " + partSize);
    }, (a, s) => {
        const mega = s.mega(), core = TEAM.core(), d = drones(cfg.unitName, mega);
        const delivered = core.items.get(Items.copper) - s.copper0;
        const merged = mega != null && mega.block.size == megaSize && Vars.world.build(s.x0, s.y0) == mega;
        const parts = Groups.build.count(boolf(b => b.block.name == "item-liquid-teleport-" + cfg.part && b.team == TEAM));
        const levels = mega == null ? "" : [0, 1, 2, 3, 4].map(p => mega.levelOf(p)).join(",");
        const spawned = mega != null && mega.unitCount() >= 3 && mega.unitCount() == d.alive;
        const subsOk = cfg.subUnit == null || (mega != null && mega.subCount() >= Math.max(1, mega.unitCount() - 2));
        s.units = mega == null ? 0 : mega.unitCount();
        return { pass: merged && parts == s.partsBefore && spawned && levels == "1,0,0,0,0" && mega.unitCap() == cfg.cap && delivered > 0 && subsOk,
                 info: "merged=" + merged + " partsLeft=" + parts + " units=" + s.units + "/" + (mega == null ? "?" : mega.unitCap()) + " drones=" + d.alive + " mining=" + d.mining
                    + " delivered=" + delivered + " levels=" + levels + " subs=" + (mega == null ? "?" : mega.subCount()) + " tier=" + (mega == null ? "?" : mega.mineTier()) };
    }, (a, s) => {
        const mega = s.mega();
        if (mega == null || s.configured) return;
        s.configured = true;
        s.partsBefore = Groups.build.count(boolf(b => b.block.name == "item-liquid-teleport-" + cfg.part && b.team == TEAM));
        mega.configured(null, Items.copper);
        mega.configured(null, jint(0));
        log(name + " merged at t" + ticks + " selected=" + mega.selectedItem() + " levels=" + [0, 1, 2, 3, 4].map(p => mega.levelOf(p)).join(",") + " otherParts=" + s.partsBefore);
    }, { long: true, track: (a, s) => { const m = s.mega(); s.units = m == null ? 0 : m.unitCount(); s.subs = m == null ? 0 : m.subCount(); }, reload: (s) => {
        const build = Vars.world.build(s.x0 + 1, s.y0 + 1);
        if (build == null || build.block.name != "item-liquid-teleport-" + name) return [{ name: "reload", pass: false, info: "build=" + build }];
        const d = drones(cfg.unitName, build);
        const levelsOk = [0, 1, 2, 3, 4].map(p => build.levelOf(p)).join(",") == "1,0,0,0,0" && build.selectedItem() == Items.copper;
        // The saved spawn progress can finish during the reload wait, so extra drones and helpers are allowed.
        const adopted = build.unitCount() >= s.units && d.alive == build.unitCount();
        const subsKept = cfg.subUnit == null || (s.subs > 0 && build.subCount() >= s.subs && build.subCount() <= build.unitCount() * build.levelOf(0));
        const reload = { name: "reload", pass: levelsOk && adopted && subsKept && d.mining > 0,
            info: "levelsOk=" + levelsOk + " units=" + build.unitCount() + "/" + s.units + " drones=" + d.alive + " mining=" + d.mining
                + " subs=" + build.subCount() + "/" + s.subs };
        build.tile.remove();
        const after = drones(cfg.unitName, build);
        return [reload, { name: "remove", pass: after.alive == 0, info: "dronesAlive=" + after.alive }];
    } });
}

mergeTest({ name: "outpost-mega", part: "outpost-small", unitName: "outpost-mega-drone", cap: 12 });
mergeTest({ name: "outpost-quad", part: "outpost", unitName: "outpost-quad-drone", subUnit: "outpost-small-drone", cap: 30 });
mergeTest({ name: "outpost-small", part: "outpost-micro", unitName: "outpost-small-drone", cap: 3, label: "outpost-small-from-micro" });

outpostTest({ name: "outpost", unitName: "outpost-drone", size: 3, offset: 2, cap: 7, minUnits: 4,
    titanium: 300, silicon: 280, thorium: 150, graphite: 0, copper: 100, lead: 100 });
outpostTest({ name: "outpost-small", unitName: "outpost-small-drone", size: 2, offset: 1, cap: 3, minUnits: 3,
    titanium: 240, silicon: 60, thorium: 0, graphite: 80, copper: 50, lead: 50 });
outpostTest({ name: "outpost-micro", unitName: "outpost-micro-drone", size: 1, offset: 1, cap: 2, minUnits: 2,
    titanium: 120, silicon: 30, thorium: 0, graphite: 40, copper: 25, lead: 25 });

function costMap(cost) {
    if (cost == null) return null;
    let out = {}, isArray = cost.length !== undefined, n = isArray ? cost.length : cost.size;
    for (let i = 0; i < n; i++) { let st = isArray ? cost[i] : cost.get(i); out[st.item.name] = Number(st.amount); }
    return out;
}
function costIs(cost, want) {
    let m = costMap(cost);
    if (m == null) return false;
    let keys = Object.keys(want);
    return Object.keys(m).length == keys.length && keys.every(k => m[k] == want[k]);
}

// Everything runs in setup and the block is removed there, so its drones never join the "outpost" test's drone count.
test("outpost-range-levels", 5, 5, (a, s) => {
    const b = place(modBlock("outpost"), a.x + 2, a.y + 2);
    const core = TEAM.core();
    core.items.add(Items.titanium, 2000);
    core.items.add(Items.silicon, 1200);
    core.items.add(Items.thorium, 300);
    const ti0 = core.items.get(Items.titanium), si0 = core.items.get(Items.silicon), th0 = core.items.get(Items.thorium);
    s.firstCostOk = costIs(b.upgradeCost(5), { titanium: 150, silicon: 80 });
    for (let i = 0; i < 11; i++) b.configured(null, jint(5));
    s.level5 = Number(b.levelOf(5));
    s.range = Number(b.droneStats().range);
    s.cost5 = JSON.stringify(costMap(b.upgradeCost(5)));
    s.cost5Ok = costIs(b.upgradeCost(5), { thorium: 150, silicon: 120 });
    s.level6 = Number(b.levelOf(6));
    s.dropRange = Number(b.droneStats().dropRange);
    s.cost6 = JSON.stringify(costMap(b.upgradeCost(6)));
    s.cost6Ok = costIs(b.upgradeCost(6), { titanium: 150, silicon: 80 });
    s.spent = (ti0 - core.items.get(Items.titanium)) + "/" + (si0 - core.items.get(Items.silicon)) + "/" + (th0 - core.items.get(Items.thorium));
    b.tile.remove();
}, (a, s) => ({
    pass: s.firstCostOk && s.level5 == 11 && s.range == 31 && s.cost5Ok && s.level6 == 0 && s.dropRange == 9 && s.cost6Ok && s.spent == "1500/920/150",
    info: "firstCostOk=" + s.firstCostOk + " level5=" + s.level5 + " range=" + s.range + " cost5=" + s.cost5 + " level6=" + s.level6
        + " dropRange=" + s.dropRange + " cost6=" + s.cost6 + " spent(ti/si/th)=" + s.spent
}));

// The fortress starts nearer than the wall, so Yuri tethers it first; track then moves it beyond range to prove the tether holds.
test("chrono-hypno", 11, 6, (a, s) => {
    s.block = place(modBlock("chrono-hypno"), a.x + 1, a.y + 2);
    s.pos = s.block.pos();
    s.fortress = spawn(UnitTypes.fortress, ENEMY, a.x + 6, a.y + 2);
    s.wall = place(Blocks.copperWall, a.x + 10, a.y + 5, ENEMY);
    s.enemyCores = ENEMY.cores().size;
    s.tetherSeen = false;
    s.moved = false;
    s.holdX = a.x + 6; s.holdY = a.y + 2;
}, (a, s) => {
    const y = s.block.yuri();
    const fortressOk = s.fortress.team == TEAM, wallOk = s.wall.team == TEAM;
    const silicon = s.block.items.get(Items.silicon), cores = ENEMY.cores().size;
    return { pass: y != null && fortressOk && wallOk && silicon == 25 && s.tetherSeen && s.moved && cores == s.enemyCores,
             info: "yuri=" + (y != null) + " fortressTeam=" + s.fortress.team + " wallTeam=" + s.wall.team + " silicon=" + silicon
                + " tetherSeen=" + s.tetherSeen + " moved=" + s.moved + " enemyCores=" + cores + "/" + s.enemyCores
                + " fortressDead=" + s.fortress.dead + " added=" + s.fortress.isAdded() + " at=" + s.fortress.tileX() + "," + s.fortress.tileY()
                + " tethers=" + (y == null ? "-" : s.block.tethers().map(t => t.target.toString()).join("|")) };
}, null, { long: true, track: (a, s) => {
    // Runs every tick: the server can lag to delta 4, so a 15 tick poll may come after one channel time,
    // and other tests' Yuri now reach 60 tiles. A fortress walks on its own; hold it nearer to Yuri than the wall.
    // After the move it is held there too, or it walks off toward our core and can drown or die before Yuri converts it.
    if (s.fortress.team == ENEMY) s.fortress.set(s.holdX * TS, s.holdY * TS);
    // Yuri reaches 60 tiles, so it spawns only after the short tests' check and cannot convert their enemy blocks.
    if (!s.fed && ticks >= FINAL_TICK) { s.block.items.add(Items.silicon, 50); s.fed = true; }
    if (s.block.yuri() == null) return;
    if (!s.tetherSeen && s.fortress.team == ENEMY) s.tetherSeen = s.block.tethers().some(t => t.target == s.fortress);
    if (!s.moved && s.tetherSeen && s.fortress.team == ENEMY) {
        // Ground units on a solid tile or off the map die at once, so the fortress goes to the first free tile
        // past Yuri's 60 tile range, in whichever direction the map has room.
        const free = t => t != null && !t.solid() && !t.floor().isDeep();
        const ox = a.x + 1, oy = a.y + 2;
        let spot = null;
        for (let d = 64; spot == null && d < 110; d++) {
            const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            for (let k = 0; k < dirs.length && spot == null; k++) {
                let x = ox + dirs[k][0] * d, y = oy + dirs[k][1] * d;
                if (free(Vars.world.tile(x, y))) spot = [x, y];
            }
        }
        if (spot == null) return;
        s.holdX = spot[0]; s.holdY = spot[1];
        s.fortress.set(s.holdX * TS, s.holdY * TS);
        s.moved = true;
        log("chrono-hypno fortress moved beyond range at t" + ticks);
    }
}, reload: (s) => {
    const build = Vars.world.build(s.pos);
    if (build == null || build.block.name != "item-liquid-teleport-chrono-hypno") return [{ name: "reload", pass: false, info: "build=" + build }];
    const pass = Number(build.level()) == 0 && build.yuri() != null;
    const r = { name: "reload", pass: pass, info: "level=" + build.level() + " yuri=" + (build.yuri() != null) };
    build.tile.remove();
    return [r];
} });

// Four 1x1 Chrono Hypnos in a 2x2 square merge into a Big Chrono Hypno; its Big Yuri tethers two enemy walls
// at once, so both convert within one channel time (120 ticks) of their placement. The walls appear only after
// Big Yuri exists, so other tests' Yuri (60 tile range) cannot convert them earlier. Big Yuri spawns only at tick 900,
// after the other Yuri tests have converted their own targets, so no other target holds one of its tethers.
test("chrono-hypno-big", 10, 5, (a, s) => {
    const part = modBlock("chrono-hypno");
    s.x0 = a.x + 1; s.y0 = a.y + 1;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) place(part, s.x0 + i, s.y0 + j);
    s.walls = null;
    s.converted = [-1, -1];
    s.big = () => { const b = Vars.world.build(s.x0, s.y0); return b != null && b.block.name == "item-liquid-teleport-chrono-hypno-big" ? b : null; };
}, (a, s) => {
    const big = s.big(), y = big == null ? null : big.yuri();
    const parts = Groups.build.count(boolf(b => b.block.name == "item-liquid-teleport-chrono-hypno" && b.team == TEAM && Math.abs(b.tileX() - s.x0) <= 1 && Math.abs(b.tileY() - s.y0) <= 1));
    const both = s.converted[0] >= 0 && s.converted[1] >= 0, together = both && Math.max(s.converted[0], s.converted[1]) - s.placedAt <= 135;
    return { pass: big != null && big.block.size == 2 && parts == 0 && y != null && y.type.name == "item-liquid-teleport-yuri-big" && together,
             info: "merged=" + (big != null) + " partsLeft=" + parts + " yuri=" + (y == null ? null : y.type.name) + " placedAt=" + s.placedAt + " convertedAt=" + s.converted.join(",") };
}, (a, s) => {
    const big = s.big();
    if (big == null) return;
    if (!s.fed && ticks >= 900) { big.items.add(Items.silicon, 50); s.fed = true; log("chrono-hypno-big fed at t" + ticks); }
    if (s.walls == null) {
        if (big.yuri() == null) return;
        s.walls = [place(Blocks.copperWall, a.x + 8, a.y, ENEMY), place(Blocks.copperWall, a.x + 8, a.y + 4, ENEMY)];
        s.placedAt = ticks;
    }
    for (let i = 0; i < 2; i++) if (s.converted[i] < 0 && s.walls[i].team == TEAM) s.converted[i] = ticks;
}, { long: true });

// Two Yuri tethered to the same wall convert it in half the channel time (120 ticks at level 0).
test("chrono-hypno-stack", 10, 5, (a, s) => {
    s.blocks = [place(modBlock("chrono-hypno"), a.x + 1, a.y + 1), place(modBlock("chrono-hypno"), a.x + 1, a.y + 3)];
    // Next to the Yuri spawn tiles, so it is their closest enemy before any other test's target.
    s.wall = place(Blocks.copperWall, a.x + 4, a.y + 2, ENEMY);
    s.spawnedAt = -1; s.convertedAt = -1;
}, (a, s) => {
    const took = s.convertedAt - s.spawnedAt;
    return { pass: s.spawnedAt >= 0 && s.convertedAt >= 0 && took < 100, info: "spawnedAt=" + s.spawnedAt + " convertedAt=" + s.convertedAt + " took=" + took };
}, (a, s) => {
    if (!s.fed && ticks >= FINAL_TICK) { s.blocks.forEach(b => b.items.add(Items.silicon, 25)); s.fed = true; }
    if (s.spawnedAt < 0 && s.blocks[0].yuri() != null && s.blocks[1].yuri() != null) s.spawnedAt = ticks;
    if (s.convertedAt < 0 && s.wall.team == TEAM) s.convertedAt = ticks;
}, { long: true });

test("chrono-hypno-upgrade", 5, 5, (a, s) => {
    const b = place(modBlock("chrono-hypno"), a.x + 2, a.y + 2);
    const core = TEAM.core();
    core.items.add(Items.titanium, 2000);
    core.items.add(Items.silicon, 1200);
    core.items.add(Items.thorium, 300);
    const ti0 = core.items.get(Items.titanium), si0 = core.items.get(Items.silicon), th0 = core.items.get(Items.thorium);
    for (let i = 0; i < 3; i++) b.configured(null, jint(0));
    s.level = Number(b.level());
    s.channel = Number(b.hypnoChannel());
    s.spent = (ti0 - core.items.get(Items.titanium)) + "/" + (si0 - core.items.get(Items.silicon)) + "/" + (th0 - core.items.get(Items.thorium));
    b.tile.remove();
}, (a, s) => ({
    pass: s.level == 3 && s.channel == 102 && s.spent == "300/280/150",
    info: "level=" + s.level + " channel=" + s.channel + " spent(ti/si/th)=" + s.spent
}));

// ── Driver ──────────────────────────────────────────────────────────────

function setupAll() {
    for (let i = 0; i < tests.length; i++) {
        let t = tests[i];
        try {
            t.area = claimArea(t.w, t.h);
            if (t.area == null) throw "no free area";
            t.setup(t.area, t.state);
            log("setup " + t.name + " at " + t.area.x + "," + t.area.y);
        } catch (e) {
            t.error = "" + e;
            log("setup " + t.name + " ERROR " + e);
            if (e.javaException) e.javaException.printStackTrace();
        }
    }
}

function runCheck(t) {
    if (t.error != null) return { pass: false, info: "setup error: " + t.error };
    try { return t.check(t.area, t.state); }
    catch (e) { return { pass: false, info: "check error: " + e }; }
}

function checkAll(long, label) {
    let passed = 0, total = 0;
    for (let i = 0; i < tests.length; i++) {
        let t = tests[i];
        if (t.long != long) continue;
        let r = runCheck(t);
        total++;
        if (r.pass) passed++;
        log("TEST " + t.name + " " + (r.pass ? "PASS" : "FAIL") + " " + r.info);
    }
    log(label + " " + (passed == total ? "PASS" : "FAIL") + " " + passed + "/" + total);
}

function reloadAll() {
    let passed = 0, total = 0;
    for (let i = 0; i < tests.length; i++) {
        let t = tests[i];
        if (!t.reload) continue;
        let results;
        if (t.error != null) results = [{ name: "reload", pass: false, info: "setup error: " + t.error }];
        else {
            try { results = t.reload(t.state); }
            catch (e) { results = [{ name: "reload", pass: false, info: "reload error: " + e }]; }
        }
        for (let j = 0; j < results.length; j++) {
            total++;
            if (results[j].pass) passed++;
            log("TEST " + t.name + "-" + results[j].name + " " + (results[j].pass ? "PASS" : "FAIL") + " " + results[j].info);
        }
    }
    log("RESULT-RELOAD " + (passed == total ? "PASS" : "FAIL") + " " + passed + "/" + total);
}

Events.on(EventType.UnitDestroyEvent, cons(e => {
    let u = e.unit;
    if (u == null || u.type == null || u.type.name.indexOf("item-liquid-teleport-outpost") != 0) return;
    let near = "";
    let tx = Math.round(u.x / TS), ty = Math.round(u.y / TS);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        let t = Vars.world.tile(tx + dx, ty + dy);
        if (t != null && t.build != null && t.build.tile == t) near += t.build.block.name + "/" + t.build.team + " ";
    }
    let ctrl = "?"; try { ctrl = u.controller().getClass().getSimpleName(); } catch (e) {}
    log("DRONE DIED " + u.type.name + " id=" + u.id + " t" + ticks + " phase=" + phase + " at " + tx + "," + ty
        + " health=" + u.health + " stack=" + u.stack.amount + " mine=" + (u.mineTile != null) + " ctrl=" + ctrl + " floor=" + (u.tileOn() == null ? "null" : u.tileOn().floor().name) + " near=[" + near.trim() + "]");
}));

Events.on(EventType.SaveWriteEvent, cons(e => {
    if (phase != 1 || saved) return;
    saved = true;
    let units = "";
    for (let i = 0; i < tests.length; i++) if (tests[i].track) units += tests[i].name + "=" + tests[i].state.units + " ";
    log("save written at t" + ticks + " tracked units: " + units.trim());
}));

Events.on(EventType.WorldLoadEvent, cons(() => { phase++; ticks = 0; claimed = []; log("world loaded " + Vars.state.map.name() + " phase=" + phase); }));

Events.run(EventType.Trigger.update, run(() => {
    if (ticks < 0) return;
    ticks++;
    try {
        if (phase == 2) {
            disarmEnemies();
            if (ticks == RELOAD_TICK) reloadAll();
            return;
        }
        if (phase != 1) return;
        disarmEnemies();
        if (ticks == SETUP_TICK) setupAll();
        if (ticks > SETUP_TICK && !saved) trackAll();
        if (ticks > SETUP_TICK && ticks < LONG_TICK && ticks % 15 == 0) pollAll();
        if (ticks == FINAL_TICK) checkAll(false, "RESULT");
        if (ticks == LONG_TICK) checkAll(true, "RESULT-LONG");
    } catch (e) {
        log("ERROR " + e);
        if (e.javaException) e.javaException.printStackTrace();
    }
}));
