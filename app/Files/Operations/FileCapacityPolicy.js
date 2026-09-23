'use strict';

function percentage(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : null;
}

export class FileCapacityPolicy {
  constructor(options = {}) {
    this.warningPercent = percentage(options.warningPercent ?? 80) ?? 80;
    this.criticalPercent = percentage(options.criticalPercent ?? 90) ?? 90;
    this.minimumFreeBytes = Math.max(0, Number(options.minimumFreeBytes || 0));
    if (this.warningPercent >= this.criticalPercent) {
      throw new TypeError('Capacity warningPercent must be lower than criticalPercent.');
    }
  }

  evaluate(capacity = {}) {
    const totalBytes = Number(capacity.totalBytes || 0);
    const freeBytes = Number(capacity.freeBytes || 0);
    const usedBytes = Number(capacity.usedBytes || Math.max(0, totalBytes - freeBytes));
    const usedPercent = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : null;
    const issues = [];

    if (capacity.available === false || capacity.status === 'UNAVAILABLE') {
      issues.push({ code: 'FILE_STORAGE_CAPACITY_UNAVAILABLE', severity: 'critical' });
    }
    if (usedPercent != null && usedPercent >= this.criticalPercent) {
      issues.push({ code: 'FILE_STORAGE_CAPACITY_CRITICAL', severity: 'critical', usedPercent });
    } else if (usedPercent != null && usedPercent >= this.warningPercent) {
      issues.push({ code: 'FILE_STORAGE_CAPACITY_WARNING', severity: 'warning', usedPercent });
    }
    if (this.minimumFreeBytes > 0 && freeBytes < this.minimumFreeBytes) {
      issues.push({ code: 'FILE_STORAGE_FREE_BYTES_LOW', severity: 'critical', freeBytes });
    }

    const critical = issues.some((issue) => issue.severity === 'critical');
    const warning = issues.some((issue) => issue.severity === 'warning');
    return Object.freeze({
      status: critical ? 'UNHEALTHY' : warning ? 'DEGRADED' : 'HEALTHY',
      driver: capacity.driver || null,
      totalBytes: totalBytes || null,
      usedBytes: totalBytes ? usedBytes : null,
      freeBytes: totalBytes ? freeBytes : null,
      usedPercent,
      issues: Object.freeze(issues),
    });
  }
}

export default FileCapacityPolicy;
