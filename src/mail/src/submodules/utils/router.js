'use strict';

class WeightedRouter {
  constructor(entries = []) {
    // entries: [{ name, weight=1, get: ()=>driver, isHealthy: ()=>boolean }]
    this.entries = entries.map(e => Object.assign({ weight: 1 }, e));
    this.ring = [];
    this.index = 0;
    this._rebuild();
  }
  _rebuild() {
    this.ring = [];
    for (const e of this.entries) {
      for (let i = 0; i < (e.weight | 0) || 1; i += 1) this.ring.push(e);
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


