'use strict';
export class WeightedStrategy {
  constructor(options = {}) { this.weights = options.weights || {}; this.random = options.random || Math.random; }
  route(candidates) {
    const pool = [...candidates]; const out = [];
    while (pool.length) {
      const total = pool.reduce((sum, name) => sum + Math.max(0, Number(this.weights[name] ?? 1)), 0);
      if (total <= 0) return [...out, ...pool];
      let cursor = this.random() * total; let index = 0;
      for (; index < pool.length; index++) { cursor -= Math.max(0, Number(this.weights[pool[index]] ?? 1)); if (cursor <= 0) break; }
      out.push(pool.splice(Math.min(index, pool.length - 1), 1)[0]);
    }
    return out;
  }
}
export default WeightedStrategy;
