const lib = require("lib");
const rules = require("chrono-converter-rules");

// Output per tick at 1x; the input drawn per output unit is outputValue / inputValue.
const OUTPUT_PER_TICK = 0.5;
const DEFAULT_SPEED = rules.DEFAULT_SPEED;
// The tank shine breathes; the fill never scales, so it stays inside its well.
const SHINE_PERIOD = 8;
const SHINE_DEPTH = 0.35;
const SHINE_PHASE = 4;
let stringInRegion, stringOutRegion, liquidInRegion, liquidOutRegion, liquidInShineRegion, liquidOutShineRegion;

// Vanilla liquids only: a liquid not listed here cannot be picked.
const LIQUID_VALUES = {
    "water": 1,
    "slag": 2,
    "oil": 3,
    "ozone": 3,
    "hydrogen": 3,
    "nitrogen": 3,
    "cryofluid": 4,
    "arkycite": 4,
    "gallium": 6,
    "cyanogen": 7,
    "neoplasm": 8
};

function liquidValue(liquid) {
    return liquid == null ? null : LIQUID_VALUES[liquid.name];
}

function convertibleLiquids() {
    let seq = new Seq();
    let liquids = Vars.content.liquids();
    for (let i = 0; i < liquids.size; i++) {
        if (liquidValue(liquids.get(i)) != null) seq.add(liquids.get(i));
    }
    return seq;
}

function conversion(inputLiquid, outputLiquid) {
    let inputValue = liquidValue(inputLiquid), outputValue = liquidValue(outputLiquid);
    if (inputValue == null || outputValue == null || inputLiquid == outputLiquid) {
        return { valid: false, ratio: 0, powerUse: 0 };
    }
    return { valid: true, ratio: outputValue / inputValue, powerUse: rules.powerFor(inputValue, outputValue) };
}

function converterConfig(inputId, outputId, speed) {
    let seq = new IntSeq(3);
    seq.add(inputId == null ? -1 : inputId);
    seq.add(outputId == null ? -1 : outputId);
    seq.add(rules.validSpeed(speed));
    return seq;
}

const blockType = extend(Block, "chrono-liquid-converter", {
    load() {
        this.super$load();
        this.region = lib.loadRegion("chrono-liquid-converter");
        stringInRegion = lib.loadRegion("chrono-item-converter-string-in");
        stringOutRegion = lib.loadRegion("chrono-item-converter-string-out");
        liquidInRegion = lib.loadRegion("chrono-liquid-converter-liquid-in");
        liquidOutRegion = lib.loadRegion("chrono-liquid-converter-liquid-out");
        liquidInShineRegion = lib.loadRegion("chrono-liquid-converter-liquid-in-shine");
        liquidOutShineRegion = lib.loadRegion("chrono-liquid-converter-liquid-out-shine");
    },

    setStats() {
        this.super$setStats();
        rules.addPowerStat(this.stats, LIQUID_VALUES);
    },

    setBars() {
        this.super$setBars();
        this.removeBar("liquid");
        rules.addPowerBar(this);
        this.addBar("input", lib.func(e => new Bar(
            prov(() => e.inputLiquid() == null ? Core.bundle.get("stat.input") : e.inputLiquid().localizedName),
            prov(() => e.inputLiquid() == null ? Pal.gray : e.inputLiquid().barColor()),
            floatp(() => e.inputLiquid() == null ? 0 : e.liquids.get(e.inputLiquid()) / e.block.liquidCapacity)
        )));
        this.addBar("output", lib.func(e => new Bar(
            prov(() => e.outputLiquid() == null ? Core.bundle.get("stat.output") : e.outputLiquid().localizedName),
            prov(() => e.outputLiquid() == null ? Pal.gray : e.outputLiquid().barColor()),
            floatp(() => e.outputLiquid() == null ? 0 : e.liquids.get(e.outputLiquid()) / e.block.liquidCapacity)
        )));
    }
});

blockType.buildVisibility = BuildVisibility.shown;
blockType.alwaysUnlocked = true;
blockType.category = Category.liquid;
blockType.size = 2;
blockType.health = 2147483647;
blockType.buildCost = 0.001;
blockType.update = true;
blockType.solid = true;
blockType.hasLiquids = true;
blockType.outputsLiquid = false;
blockType.hasPower = true;
blockType.configurable = true;
blockType.saveConfig = true;
blockType.liquidCapacity = 10000;
blockType.noUpdateDisabled = true;
blockType.requirements = ItemStack.with();
lib.enableAllEnvironments(blockType);

blockType.config(IntSeq, lib.cons2((tile, seq) => {
    tile.setRecipeConfig(seq.size > 0 ? seq.get(0) : -1, seq.size > 1 ? seq.get(1) : -1, seq.size > 2 ? seq.get(2) : DEFAULT_SPEED);
}));
blockType.configClear(tile => { tile.setRecipeConfig(-1, -1, DEFAULT_SPEED); });
blockType.consumePowerDynamic(new Floatf({ get: b => {
    try {
        return b.dynamicPowerUse();
    } catch (e) {
        return 0;
    }
}}));

blockType.buildType = prov(() => {
    let inputLiquid = null;
    let outputLiquid = null;
    let speed = DEFAULT_SPEED;

    function byId(id) {
        let liquids = Vars.content.liquids();
        if (id == null || id < 0 || id >= liquids.size) return null;
        let liquid = liquids.get(id);
        return liquidValue(liquid) == null ? null : liquid;
    }

    function acceptsInput(liquid) {
        return conversion(inputLiquid, outputLiquid).valid && liquid == inputLiquid;
    }

    return new JavaAdapter(Building, {
        setRecipeConfig(inputId, outputId, speedValue) {
            inputLiquid = byId(inputId);
            outputLiquid = byId(outputId);
            speed = rules.validSpeed(speedValue);
        },

        inputLiquid() { return inputLiquid; },
        outputLiquid() { return outputLiquid; },

        recipe() {
            return conversion(inputLiquid, outputLiquid);
        },

        canConvert(recipe) {
            if (!recipe.valid || this.liquids == null) return false;
            return this.liquids.get(inputLiquid) > 0.001 && this.liquids.get(outputLiquid) < blockType.liquidCapacity - 0.001;
        },

        recipePowerUse() {
            let recipe = this.recipe();
            return recipe.valid ? recipe.powerUse * rules.speedPowerMultiplier(speed) : 0;
        },

        dynamicPowerUse() {
            return this.canConvert(this.recipe()) ? this.recipePowerUse() : 0;
        },

        updateTile() {
            let recipe = this.recipe();
            if (this.canConvert(recipe) && this.efficiency > 0.001) {
                let out = OUTPUT_PER_TICK * speed * this.edelta();
                let scale = Math.min(1,
                    this.liquids.get(inputLiquid) / (out * recipe.ratio),
                    (blockType.liquidCapacity - this.liquids.get(outputLiquid)) / out);
                this.liquids.remove(inputLiquid, out * recipe.ratio * scale);
                this.liquids.add(outputLiquid, out * scale);
            }
            if (outputLiquid != null) this.pushOutput();
        },

        // Vanilla dumpLiquid only evens out how full the two blocks are, and with a 10000 capacity
        // that stops at about a tenth of a neighbour's capacity, so fill each neighbour directly.
        pushOutput() {
            let have = this.liquids.get(outputLiquid);
            let prox = this.proximity;
            for (let i = 0; i < prox.size && have > 0.001; i++) {
                let other = prox.get(i);
                if (other == null || other.team != this.team || !other.block.hasLiquids) continue;
                other = other.getLiquidDestination(this, outputLiquid);
                if (other == null || other == this || !other.acceptLiquid(this, outputLiquid)) continue;
                let amount = Math.min(have, other.block.liquidCapacity - other.liquids.get(outputLiquid));
                if (amount <= 0.001) continue;
                other.handleLiquid(this, outputLiquid, amount);
                this.liquids.remove(outputLiquid, amount);
                have -= amount;
            }
        },

        draw() {
            this.super$draw();
            let drawSize = blockType.size * Vars.tilesize;
            if (inputLiquid != null) {
                Draw.color(inputLiquid.color);
                Draw.rect(stringInRegion, this.x, this.y, drawSize, drawSize);
                Draw.rect(liquidInRegion, this.x, this.y, drawSize, drawSize);
                Draw.color(Color.white, 1 - Mathf.absin(Time.time, SHINE_PERIOD, SHINE_DEPTH));
                Draw.rect(liquidInShineRegion, this.x, this.y, drawSize, drawSize);
            }
            if (outputLiquid != null) {
                Draw.color(outputLiquid.color);
                Draw.rect(stringOutRegion, this.x, this.y, drawSize, drawSize);
                Draw.rect(liquidOutRegion, this.x, this.y, drawSize, drawSize);
                Draw.color(Color.white, 1 - Mathf.absin(Time.time + SHINE_PHASE, SHINE_PERIOD, SHINE_DEPTH));
                Draw.rect(liquidOutShineRegion, this.x, this.y, drawSize, drawSize);
            }
            Draw.reset();
        },

        buildConfiguration(table) {
            table.table(cons(t => {
                lib.addResourceGrid(t, convertibleLiquids(), () => inputLiquid, v => {
                    this.configure(converterConfig(v == null ? -1 : v.id, outputLiquid == null ? -1 : outputLiquid.id, speed));
                }, Core.bundle.get("stat.input"));
            })).growX().row();
            table.table(cons(t => {
                lib.addResourceGrid(t, convertibleLiquids(), () => outputLiquid, v => {
                    this.configure(converterConfig(inputLiquid == null ? -1 : inputLiquid.id, v == null ? -1 : v.id, speed));
                }, Core.bundle.get("stat.output"));
            })).growX().row();
            table.table(cons(t => {
                rules.addSpeedDropdown(t, () => speed, level => {
                    this.configure(converterConfig(inputLiquid == null ? -1 : inputLiquid.id, outputLiquid == null ? -1 : outputLiquid.id, level));
                });
            })).growX().row();
        },

        config() {
            return converterConfig(inputLiquid == null ? -1 : inputLiquid.id, outputLiquid == null ? -1 : outputLiquid.id, speed);
        },

        // source is null when lib probes the block for link filters.
        acceptLiquid(source, liquid) {
            return acceptsInput(liquid) && this.liquids.get(liquid) < blockType.liquidCapacity;
        },

        chronoConsumesLiquid(liquid) { return acceptsInput(liquid); },
        chronoConsumesAnyLiquid() { return conversion(inputLiquid, outputLiquid).valid; },
        chronoOutputsLiquid(liquid) { return conversion(inputLiquid, outputLiquid).valid && liquid == outputLiquid; },
        chronoOutputsAnyLiquid() { return conversion(inputLiquid, outputLiquid).valid; },

        version() {
            return 1;
        },

        write(write) {
            this.super$write(write);
            write.s(inputLiquid == null ? -1 : inputLiquid.id);
            write.s(outputLiquid == null ? -1 : outputLiquid.id);
            write.s(speed);
        },

        read(read, revision) {
            this.super$read(read, revision);
            inputLiquid = byId(read.s());
            outputLiquid = byId(read.s());
            speed = rules.validSpeed(read.s());
        }
    });
});

module.exports = blockType;
