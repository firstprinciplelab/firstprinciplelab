'use strict';
export class CostAwareStrategy {
  constructor(options = {}) { this.costs = options.costs || {}; this.metrics = options.metrics || null; }
  route(candidates) {
    return [...candidates].sort((a, b) => {
      const cost = Number(this.costs[a] ?? 1) - Number(this.costs[b] ?? 1);
      if (cost) return cost;
      return (this.metrics?.provider?.(b)?.successRate || 1) - (this.metrics?.provider?.(a)?.successRate || 1);
    });
  }
}
export default CostAwareStrategy;
