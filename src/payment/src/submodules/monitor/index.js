'use strict';

class Monitor {
  constructor() { this.resetMetrics(); }
  recordTransaction(success, responseTime) { this.metrics.totalTransactions++; this.metrics[success ? 'successfulTransactions' : 'failedTransactions']++; if (Number.isFinite(responseTime)) { this.metrics.responseTimeCount++; this.metrics.responseTimeTotal += responseTime; this.metrics.responseTimeMin = Math.min(this.metrics.responseTimeMin, responseTime); this.metrics.responseTimeMax = Math.max(this.metrics.responseTimeMax, responseTime); } }
  recordWebhookEvent() { this.metrics.webhookEvents++; }
  recordError() { this.metrics.errors++; }
  getMetrics() { return { ...this.metrics, responseTimeMin: this.metrics.responseTimeCount ? this.metrics.responseTimeMin : 0, averageResponseTime: this.metrics.responseTimeCount ? this.metrics.responseTimeTotal / this.metrics.responseTimeCount : 0 }; }
  resetMetrics() { this.metrics = { totalTransactions: 0, successfulTransactions: 0, failedTransactions: 0, webhookEvents: 0, errors: 0, responseTimeCount: 0, responseTimeTotal: 0, responseTimeMin: Infinity, responseTimeMax: 0 }; }
}
module.exports = Monitor;
