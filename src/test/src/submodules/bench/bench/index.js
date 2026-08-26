'use strict';
const { performance } = require('node:perf_hooks');

class Bench {
  constructor(cfg){ this.cfg = cfg; }
  async run() {
    const loops = 1e6;
    const t0 = performance.now();
    let s = 0;
    for (let i=0;i<loops;i++){ s += i & 1; }
    const t1 = performance.now();
    const ns = (t1 - t0);
    console.log(`[rnt] bench: ${loops} ops in ${ns.toFixed(2)} ms (${(loops/ns*1000).toFixed(0)} ops/sec)`);
  }
}
module.exports = { Bench };
