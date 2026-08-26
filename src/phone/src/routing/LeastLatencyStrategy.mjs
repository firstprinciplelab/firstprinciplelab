'use strict';
export class LeastLatencyStrategy {
  constructor(options = {}) { this.metrics = options.metrics || null; }
  route(candidates) { return [...candidates].sort((a, b) => (this.metrics?.provider?.(a)?.averageLatency || 0) - (this.metrics?.provider?.(b)?.averageLatency || 0)); }
}
export default LeastLatencyStrategy;
