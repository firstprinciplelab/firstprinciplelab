
'use strict';
class MetricsCollector {
  constructor() { this.data = { totalSends: 0, totalSuccesses: 0, totalFailures: 0, totalResponseTime: 0, totalAttempts: 0 }; }
  recordSend() { this.data.totalSends += 1; }
  recordAttempt() { this.data.totalAttempts += 1; }
  recordSuccess(ms = 0) { this.data.totalSuccesses += 1; this.data.totalResponseTime += Number(ms || 0); }
  recordFailure(ms = 0) { this.data.totalFailures += 1; this.data.totalResponseTime += Number(ms || 0); }
  getAverageResponseTime() { const completed = this.data.totalSuccesses + this.data.totalFailures; return completed ? this.data.totalResponseTime / completed : 0; }
  getMetrics() { return { ...this.data, averageResponseTime: this.getAverageResponseTime() }; }
  snapshot() { return { legacy: this.getMetrics() }; }
}
module.exports = MetricsCollector;
