'use strict';
class AlertManager {
  constructor(options = {}) { this.errorThreshold = options.errorThreshold || 3; this.alert = options.alert || ((message) => console.error(message)); }
  checkAndAlert(metrics) { const messages = []; if (metrics.failedTransactions >= this.errorThreshold) messages.push(`High number of failed transactions detected: ${metrics.failedTransactions}`); if (metrics.errors >= this.errorThreshold) messages.push(`High error rate detected: ${metrics.errors} errors`); for (const message of messages) this.sendAlert(message); return messages; }
  sendAlert(message) { return this.alert(`[ALERT] ${new Date().toISOString()} - ${message}`); }
}
module.exports = AlertManager;
