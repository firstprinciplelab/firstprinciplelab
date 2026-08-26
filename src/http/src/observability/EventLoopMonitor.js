'use strict';

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

export class EventLoopMonitor {
  constructor(options = {}) {
    this.enabled = false;
    this.resolution = Math.max(1, Number(options.resolution || 20));
    this._histogram = null;
    this._utilizationBaseline = performance.eventLoopUtilization();
    if (options.enabled === true) this.enable();
  }

  snapshot({ resetUtilization = false } = {}) {
    const histogram = this._histogram;
    const utilization = performance.eventLoopUtilization(this._utilizationBaseline);
    if (resetUtilization) this._utilizationBaseline = performance.eventLoopUtilization();
    if (!histogram) {
      return {
        enabled: false,
        utilization: finite(utilization.utilization),
        activeMs: nsToMs(utilization.active * 1e6),
        idleMs: nsToMs(utilization.idle * 1e6),
      };
    }
    return {
      enabled: true,
      minMs: finiteNs(histogram.min),
      maxMs: finiteNs(histogram.max),
      meanMs: finiteNs(histogram.mean),
      stddevMs: finiteNs(histogram.stddev),
      p50Ms: finiteNs(histogram.percentile(50)),
      p95Ms: finiteNs(histogram.percentile(95)),
      p99Ms: finiteNs(histogram.percentile(99)),
      utilization: finite(utilization.utilization),
      activeMs: finite(utilization.active),
      idleMs: finite(utilization.idle),
    };
  }

  enable() {
    if (this._histogram) return this;
    this.enabled = true;
    this._utilizationBaseline = performance.eventLoopUtilization();
    this._histogram = monitorEventLoopDelay({ resolution: this.resolution });
    this._histogram.enable();
    return this;
  }

  disable() {
    this.enabled = false;
    this._histogram?.disable();
    this._histogram = null;
    return this;
  }

  reset() {
    this._histogram?.reset();
    this._utilizationBaseline = performance.eventLoopUtilization();
    return this;
  }

  close() { return this.disable(); }
}

function finiteNs(value) {
  return Number.isFinite(value) ? value / 1e6 : 0;
}

function finite(value) {
  return Number.isFinite(value) ? value : 0;
}

function nsToMs(value) {
  return Number.isFinite(value) ? value / 1e6 : 0;
}
