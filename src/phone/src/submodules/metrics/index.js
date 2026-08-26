'use strict';
class MetricsCollector {
  constructor() { this.data = { totalSends: 0, totalSuccesses: 0, totalFailures: 0, totalResponseTime: 0 }; }
  recordSend() { this.data.totalSends++; } recordSuccess(ms = 0) { this.data.totalSuccesses++; this.data.totalResponseTime += Number(ms) || 0; } recordFailure(ms = 0) { this.data.totalFailures++; this.data.totalResponseTime += Number(ms) || 0; }
  replace(value = {}) { Object.assign(this.data, { totalSends: Number(value.totalSends || 0), totalSuccesses: Number(value.totalSuccesses || 0), totalFailures: Number(value.totalFailures || 0), totalResponseTime: Number(value.totalResponseTime || 0) }); }
  getAverageResponseTime() { const completed = this.data.totalSuccesses + this.data.totalFailures; return completed ? this.data.totalResponseTime / completed : 0; }
  getMetrics() { return { ...this.data, averageResponseTime: this.getAverageResponseTime() }; }
}
module.exports = MetricsCollector;
