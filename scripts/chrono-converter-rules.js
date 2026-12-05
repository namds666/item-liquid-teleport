const lib = require("lib");

const DEFAULT_SPEED = 2;
const SPEED_LEVELS = [1, 2, 4, 8, 16, 32, 64, 128];
const BASE_POWER = 0.4;
const OUTPUT_POWER_SCALE = 0.25;
const UPGRADE_POWER_SCALE = 0.6;
const DIFFERENCE_POWER_SCALE = 0.15;

function validSpeed(speed) {
    for (let i = 0; i < SPEED_LEVELS.length; i++) {
        if (SPEED_LEVELS[i] == speed) return speed;
    }
    return DEFAULT_SPEED;
}

function speedPowerMultiplier(speed) {
    let level = Math.log(speed) / Math.log(2);
    return speed * (1 + level * 0.35);
}

// Power per tick at 1x for one recipe, from the input and output values.
function powerFor(inputValue, outputValue) {
    let upgrade = Math.max(0, outputValue - inputValue);
    let difference = Math.abs(outputValue - inputValue);
    return BASE_POWER + outputValue * OUTPUT_POWER_SCALE + upgrade * UPGRADE_POWER_SCALE + difference * DIFFERENCE_POWER_SCALE;
}

function perSecond(perTick) {
    return UI.formatAmount(Math.round(perTick * 60));
}

// Draw depends on the recipe and the speed, so the stat page shows the range over every recipe at 1x and at the top speed.
function addPowerStat(stats, values) {
    let lo = Infinity, hi = 0;
    for (let a in values) for (let b in values) {
        if (a == b) continue;
        let p = powerFor(values[a], values[b]);
        lo = Math.min(lo, p); hi = Math.max(hi, p);
    }
    let top = SPEED_LEVELS[SPEED_LEVELS.length - 1], unit = StatUnit.powerSecond.localized();
    stats.add(Stat.powerUse, new StatValue({ display: table => {
        table.add(perSecond(lo) + " - " + perSecond(hi) + " " + unit + " [lightgray](1x)").left().row();
        table.add(perSecond(lo * speedPowerMultiplier(top)) + " - " + perSecond(hi * speedPowerMultiplier(top)) + " " + unit + " [lightgray](" + top + "x)").left();
    }}));
}

// Shows the draw of the chosen recipe at the chosen speed, also while the block is idle.
function addPowerBar(block) {
    block.addBar("power-use", lib.func(e => new Bar(
        prov(() => Core.bundle.get("stat.poweruse") + ": " + perSecond(e.recipePowerUse()) + StatUnit.perSecond.localized()),
        prov(() => Pal.powerBar),
        floatp(() => e.dynamicPowerUse() > 0 ? e.power.status : 0)
    )));
}

function addSpeedDropdown(table, getSpeed, setSpeed) {
    lib.addDropdown(table, () => Core.bundle.get("stat.speed") + ": " + getSpeed() + "x", null, c => {
        for (let i = 0; i < SPEED_LEVELS.length; i++) {
            let level = SPEED_LEVELS[i];
            c.button(level + "x", Styles.togglet, run(() => setSpeed(level))).size(58, 40).pad(2).checked(boolf(b => getSpeed() == level));
            if (i == 3) c.row();
        }
    });
}

module.exports = {
    DEFAULT_SPEED: DEFAULT_SPEED,
    SPEED_LEVELS: SPEED_LEVELS,
    validSpeed: validSpeed,
    speedPowerMultiplier: speedPowerMultiplier,
    powerFor: powerFor,
    addPowerStat: addPowerStat,
    addPowerBar: addPowerBar,
    addSpeedDropdown: addSpeedDropdown,
};
