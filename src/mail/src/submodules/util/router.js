"use strict";

class WeightedRouter {
    constructor(entries = []) {
        // entries: [{ name, weight=1, get: ()=>driver, isHealthy: ()=>boolean }]
        this.entries = entries.map((e) => Object.assign({ weight: 1 }, e));
        this.ring = [];
        this.index = 0;
        this._rebuild();
    }

    _rebuild() {
        // 1
        this.ring = [];
        for (const e of this.entries) {
            //for (let i = 0; i < (e.weight | 0) || 1; i += 1) this.ring.push(e);
            const wRaw = Number.isFinite(+e.weight) ? +e.weight | 0 : 1;
            const w = wRaw > 0 ? wRaw : 1;
            for (let i = 0; i < w; i += 1) this.ring.push(e);
        }
        this.index = 0;
    }
    _rebuildOLDER() {
        this.ring = [];
        for (const e of this.entries) {
            // ensure a safe, positive integer weight (default 1)
            const wRaw = Number.isFinite(+e.weight) ? +e.weight | 0 : 1;
            const w = wRaw > 0 ? wRaw : 1;
            for (let i = 0; i < w; i += 1) this.ring.push(e);
        }
        this.index = 0;
    }

    next() {
        if (this.ring.length === 0) return null;
        const tries = this.ring.length;
        for (let i = 0; i < tries; i += 1) {
            const e = this.ring[this.index % this.ring.length];
            this.index += 1;
            if (!e.isHealthy || e.isHealthy() !== false) return e;
        }
        return this.ring[(this.index - 1) % this.ring.length];
    }
}

module.exports = { WeightedRouter };


