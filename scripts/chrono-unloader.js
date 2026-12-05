
const lib = require("lib");
const warmupSpeed = 0.05;
let topRegion, bottomRegion, rotatorRegion;
const HUE = lib.chronoHue("chrono-unloader"), WELL = lib.chronoWell("chrono-unloader");
const outEffect = lib.transferEffect(HUE, false);
const blockType = extend(StorageBlock, "chrono-unloader", {
    load() {
        this.super$load();
        topRegion     = lib.loadRegion("chrono-unloader-top");
        bottomRegion  = lib.loadRegion("chrono-unloader-bottom");
        rotatorRegion = lib.loadRegion("chrono-unloader-rotator");
    },
    init() { this.super$init(); this.acceptsItems = false; },
    setBars() {
        this.super$setBars();
        this.barMap.put("capacity", lib.func(e => new Bar(
            prov(() => Core.bundle.format("bar.capacity", UI.formatAmount(e.block.itemCapacity))),
            prov(() => Pal.items),
            floatp(() => e.items.total() / (e.block.itemCapacity * Vars.content.items().count(boolf(i => i.unlockedNow()))))
        )));
    },
    outputsItems() { return true; },
    pointConfig(config, transformer) {
        if (lib.isStringConfig(config)) return lib.pointTransportConfig(config, transformer);
        if (!IntSeq.__javaObject__.isInstance(config)) return config;
        if (config.size < 2) return config;
        let lc = Math.max(0, Math.min(config.get(1), Math.floor((config.size - 2) / 2)));
        let ns = new IntSeq(config.size);
        ns.add(config.get(0)); ns.add(lc);
        for (let i = 0; i < lc; i++) {
            let base = 2 + i * 2;
            let p = new Point2(config.get(base)*2-1, config.get(base+1)*2-1);
            transformer.get(p);
            ns.add((p.x+1)/2);
            ns.add((p.y+1)/2);
        }
        for (let i = 2 + lc * 2; i < config.size; i++) ns.add(config.get(i));
        return ns;
    },
});
blockType.buildVisibility = BuildVisibility.shown;
blockType.alwaysUnlocked  = true;
blockType.category        = Category.distribution;
blockType.size            = 1;
blockType.health          = 2147483647;
blockType.buildCost       = 0.001;
blockType.update          = true;
blockType.solid           = true;
blockType.hasItems        = true;
blockType.configurable    = true;
blockType.saveConfig      = false;
blockType.itemCapacity    = 100;
blockType.noUpdateDisabled = true;
blockType.requirements    = ItemStack.with();
lib.enableAllEnvironments(blockType);

blockType.config(IntSeq, lib.cons2((tile, seq) => {
    let lc = seq.get(1), lx = null, nl = new Seq(true, lc, java.lang.Integer);
    for (let i = 2; i < 2 + lc*2; i++) { let n = seq.get(i); if (lx == null) lx = n; else { nl.add(lib.int(Point2.pack(lx + tile.tileX(), n + tile.tileY()))); lx = null; } }
    tile.setItemTypeId(seq.get(0)); tile.setLinks(nl);
    if (seq.size >= 2 + lc*2 + 6) tile.setAutoFlagsFromSeq(seq, 2 + lc*2);
    if (seq.size >= 2 + lc*2 + 7) tile.setAutoSteal(seq.get(2 + lc*2 + 6) > 0);
    if (seq.size >= 2 + lc*2 + 8) tile.setAutoLiquid(seq.get(2 + lc*2 + 7) > 0);
    if (seq.size >= 2 + lc*2 + 9) tile.setAutoCore(seq.get(2 + lc*2 + 8) > 0);
}));
blockType.config(java.lang.String, lib.cons2((tile, text) => {
    let cfg = lib.readTransportConfig(text, tile.tileX(), tile.tileY(), 9);
    if (cfg == null) return;
    tile.setItemTypeId(cfg.selectedId);
    tile.setLinks(cfg.links);
    tile.setAutoFlagsFromArray(cfg.autoFlags);
}));
blockType.config(java.lang.Boolean, lib.cons2((tile, value) => { tile.clearAllLinks(); }));
blockType.config(java.lang.Integer, lib.cons2((tile, int) => { tile.setOneLink(int); }));
blockType.config(Item, lib.cons2((tile, item) => { tile.setItemTypeId(item.id); }));
blockType.configClear(tile => { tile.setItemTypeId(null); });

const theGroup = new EntityGroup(Building, false, false);
blockType.buildType = prov(() => {
    const MAX_LOOP = 100, FRAME_DELAY = 5;
    const timer = new Interval(6);
    let itemType = null, links = new Seq(java.lang.Integer), deadLinks = new Seq(java.lang.Integer);
    let autoFlags = [false, false, false, false, false, false, false, false], autoSteal = false;
    let slowdownDelay = 0, warmup = 0, rotateDeg = 0, rotateSpeed = 0, consValid = false;
    const looper = (() => { let idx = 0; return { next(m) { if (idx < 0 || idx >= m) idx = m-1; let v = idx; idx--; return v; } }; })();
    function lvt(the, t) { return t && t.items != null; }
    function lv(the, pos) { if (pos == null || pos == -1) return false; return lvt(the, Vars.world.build(pos)); }
    function canAccessSource(the, t) {
        if (t == null || t.team == null) return false;
        return autoSteal ? t.team != the.team : t.team == the.team;
    }
    function pruneLinks(the) {
        for (let i = links.size-1; i >= 0; i--) {
            let t = Vars.world.build(links.get(i));
            if (t != null && !canAccessSource(the, t)) links.remove(i);
        }
    }
    function sourceFilterFor(the, t) { return canAccessSource(the, t) && (itemType == null ? lib.buildOutputsAnyItem(t) : lib.buildOutputsItem(t, itemType)); }
    const clearFn = () => java.lang.Boolean.FALSE;
    const scanJob = lib.makeScanJob(autoFlags, 50);
    const batchApply = lib.makeBatchApply(() => links);
    function transferItem(the, source, item) {
        if (!lib.buildOutputsItem(source, item)) return false;
        let cnt = source.items.get(item);
        let acc = Math.min(cnt, the.acceptStack(item, Math.min(cnt, 500), source));
        if (acc <= 0) return false;
        the.handleStack(item, acc, source);
        source.removeStack(item, acc);
        for (let t = acc; t > 0; t--) source.itemTaken(item);
        for (let t = 0; t < FRAME_DELAY; t++) the.dump(item);
        return true;
    }
    function dumpStored(the) {
        if (itemType != null) {
            the.dump(itemType);
            return;
        }
        for (let i = 0; i < Vars.content.items().size; i++) {
            let item = Vars.content.items().get(i);
            if (the.items.get(item) > 0) the.dump(item);
        }
    }
    return new JavaAdapter(StorageBlock.StorageBuild, {
        getLinks() { return links; },
        // Clear All Links: also forget dead links, or a target rebuilt on an old tile links again.
        clearAllLinks() { links = new Seq(java.lang.Integer); deadLinks.clear(); },
        getItemType() { return itemType; },
        setLinks(v) {
            links = v;
            for (let i = links.size-1; i >= 0; i--) {
                let t = Vars.world.build(links.get(i));
                if (!lvt(this, t)) links.remove(i); else links.set(i, lib.int(t.pos()));
            }
        },
        setOneLink(v) {
            let int = new java.lang.Integer(v);
            if (!links.remove(boolf(i => i == int))) links.add(int);
        },
        setAutoFlagsFromSeq(seq, offset) { for (let i = 0; i < 6; i++) autoFlags[i] = (offset + i < seq.size) && seq.get(offset + i) > 0; },
        setAutoFlagsFromArray(values) {
            for (let i = 0; i < 6; i++) autoFlags[i] = !!values[i];
            autoSteal = !!values[6];
            autoFlags[6] = !!values[7];
            autoFlags[7] = !!values[8];
            pruneLinks(this);
        },
        setAutoSteal(v) { autoSteal = !!v; pruneLinks(this); },
        setAutoLiquid(v) { autoFlags[6] = !!v; },
        setAutoCore(v) { autoFlags[7] = !!v; },
        deadLink(v) {
            if (Vars.net.client()) return;
            let int = new java.lang.Integer(v);
            if (links.contains(boolf(i => i == int))) this.configure(int);
            deadLinks.add(int);
        },
        tryResumeDeadLink(v) {
            if (Vars.net.client()) return;
            let int = new java.lang.Integer(v);
            if (!deadLinks.remove(boolf(i => i == int))) return;
            if (lv(this, int)) this.configure(new java.lang.Integer(Vars.world.build(int).pos()));
        },
        setItemTypeId(v) { itemType = (!v && v !== 0 || v < 0) ? null : Vars.content.items().get(v); },
        updateTile() {
            let linksMoved = 0;
            if (timer.get(1, FRAME_DELAY)) {
                consValid = this.efficiency > 0;
                if (consValid) {
                    let max = links.size;
                    for (let i = 0; i < Math.min(MAX_LOOP, max); i++) {
                        let idx = looper.next(max), pos = links.get(idx);
                        if (pos == null || pos == -1) { this.configure(lib.int(pos)); continue; }
                        let lt = Vars.world.build(pos);
                        if (!lvt(this, lt)) { this.deadLink(pos); if (--max <= 0) break; continue; }
                        if (!sourceFilterFor(this, lt)) continue;
                        let moved = false;
                        if (itemType != null) {
                            moved = transferItem(this, lt, itemType);
                        } else {
                            for (let j = 0; j < Vars.content.items().size; j++) {
                                if (transferItem(this, lt, Vars.content.items().get(j))) moved = true;
                            }
                        }
                        if (moved) linksMoved++;
                    }
                }
                if (consValid && linksMoved > 0) slowdownDelay = 60;
                else if (!consValid) slowdownDelay = 0;
                if (this.enabled && rotateSpeed > 0.5) lib.transferPulse(this, outEffect, linksMoved);
                for (let i = 0; i < FRAME_DELAY; i++) dumpStored(this);
            }
            scanJob.tick(this, () => links, lvt, clearFn, batchApply, b => sourceFilterFor(this, b));
            warmup = Mathf.lerpDelta(warmup, consValid ? 1 : 0, warmupSpeed);
            rotateSpeed = Mathf.lerpDelta(rotateSpeed, slowdownDelay > 0 ? 1 : 0, warmupSpeed);
            slowdownDelay = Math.max(0, slowdownDelay - 1);
            if (warmup > 0) rotateDeg += rotateSpeed;
        },
        draw() {
            this.super$draw();
            Draw.color(WELL, warmup); Draw.rect(bottomRegion, this.x, this.y);
            Draw.color(HUE, warmup); Draw.rect(rotatorRegion, this.x, this.y, rotateDeg);
            Draw.color(); Draw.rect(topRegion, this.x, this.y);
            Draw.color(itemType == null ? Color.clear : itemType.color);
            Draw.rect("unloader-center", this.x, this.y); Draw.color();
        },
        display(table) {
            this.super$display(table);
            if (this.items != null) {
                table.row(); table.left();
                table.table(cons(l => {
                    let map = new ObjectMap();
                    l.update(run(() => {
                        l.clearChildren(); l.left();
                        let seq = new Seq(Item);
                        this.items.each(new ItemModule.ItemConsumer({ accept(item, amount) { map.put(item, amount); seq.add(item); } }));
                        map.each(lib.cons2((item, amount) => {
                            l.image(item.uiIcon).padRight(3.0);
                            l.label(prov(() => '  ' + Strings.fixed(seq.contains(item) ? amount : 0, 0))).color(Color.lightGray);
                            l.row();
                        }));
                    }));
                })).left();
            }
        },
        drawConfigure() {
            let sin = Mathf.absin(Time.time, 6, 1); Lines.stroke(1);
            Drawf.circles(this.x, this.y, (this.tile.block().size/2+1)*Vars.tilesize+sin-2, Pal.accent);
            for (let i = 0; i < links.size; i++) {
                let pos = links.get(i);
                if (lv(this, pos)) { let lt = Vars.world.build(pos); Drawf.square(lt.x, lt.y, lt.block.size*Vars.tilesize/2+1, Pal.place); }
            }
        },
        onConfigureBuildTapped(other) {
            if (this == other) { this.configure(-1); return false; }
            if (other && other.items != null) {
                let pos = new java.lang.Integer(other.pos());
                if (canAccessSource(this, other) || links.contains(boolf(i => i == pos))) this.configure(pos);
                return false;
            }
            return true;
        },
        buildConfiguration(table) {
            table.table(cons(t => {
                let chk = new CheckBox("Auto Steal");
                chk.setChecked(autoSteal);
                chk.changed(run(() => { this.setAutoSteal(chk.isChecked()); this.configure(this.config()); }));
                t.add(chk).left();
            })).row();
            table.table(cons(t => {
                lib.addAutoConnectButtons(t, this, () => links, lvt, clearFn, autoFlags, b => sourceFilterFor(this, b));
            })).row();
            table.table(cons(t => {
                lib.addResourceGrid(t, Vars.content.items(), () => itemType, v => { this.configure(v); });
            })).row();
        },
        config() {
            return lib.transportConfig(itemType == null ? -1 : itemType.id, links, this.tile.x, this.tile.y, autoFlags.slice(0, 6).concat([autoSteal, autoFlags[6], autoFlags[7]]));
        },
        outputsItems() { return true; },
        add() { if (this.added) return; theGroup.add(this); this.super$add(); },
        remove() { if (!this.added) return; theGroup.remove(this); this.super$remove(); },
        version() { return 7; },
        canDump(to, item) { return this.linkedCore == null && !links.contains(boolf(pos => { return to == Vars.world.build(pos); })); },
        acceptItem(source, item) { return this.linkedCore != null; },
        acceptStack(item, amount, source) {
            if (this.linkedCore != null) return this.linkedCore.acceptStack(item, amount, source);
            return Math.min(this.getMaximumAccepted(item) - this.items.get(item), amount);
        },
        write(write) {
            this.super$write(write);
            write.s(itemType == null ? -1 : itemType.id); write.s(links.size);
            let it = links.iterator(); while (it.hasNext()) write.i(it.next());
            write.bool(autoFlags[0]); write.bool(autoFlags[1]); write.bool(autoFlags[2]); write.bool(autoFlags[3]); write.bool(autoFlags[4]); write.bool(autoFlags[5]);
            write.bool(autoSteal);
            write.bool(autoFlags[6]);
            write.bool(autoFlags[7]);
        },
        read(read, revision) {
            this.super$read(read, revision);
            let id = read.s(); itemType = id == -1 ? null : Vars.content.items().get(id);
            links = new Seq(java.lang.Integer);
            let sz = read.s(); for (let i = 0; i < sz; i++) links.add(new java.lang.Integer(read.i()));
            if (revision >= 3) { autoFlags[0] = read.bool(); autoFlags[1] = read.bool(); autoFlags[2] = read.bool(); autoFlags[3] = read.bool(); }
            if (revision >= 4) { autoFlags[4] = read.bool(); autoFlags[5] = read.bool(); }
            if (revision >= 5) autoSteal = read.bool();
            if (revision >= 6) autoFlags[6] = read.bool();
            if (revision >= 7) autoFlags[7] = read.bool();
        },
    }, blockType);
});
Events.on(BlockBuildEndEvent, cons(e => {
    if (!e.breaking) theGroup.each(cons(cen => { cen.tryResumeDeadLink(e.tile.pos()); }));
}));

module.exports = blockType;
