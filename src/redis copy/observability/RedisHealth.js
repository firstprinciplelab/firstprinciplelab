'use strict';
// src/redis/observability/RedisHealth.js
export class RedisHealth {
  constructor(client, options = {}) {
    this.client = client;
    this.options = options;
  }

  liveness() {
    const destroyed = this.client?._destroyed === true;
    return {
      status: destroyed ? 'down' : 'up',
      alive: !destroyed,
      checkedAt: Date.now(),
    };
  }

  readiness() {
    const connection = this.client?.connection?.health?.() || null;
    const pressure = this.pressure();
    const ready = this.client?.isReady?.() === true && pressure.status !== 'critical';
    return {
      status: ready ? 'ready' : 'not_ready',
      ready,
      connection,
      pressure,
      checkedAt: Date.now(),
    };
  }

  dependency() {
    const ready = this.client?.isReady?.() === true;
    return {
      status: ready ? 'available' : 'unavailable',
      available: ready,
      endpoint: this.client?.connection?.endpoint?.() || null,
      capabilities: this.client?.capabilities?.() || null,
      checkedAt: Date.now(),
    };
  }

  pressure() {
    const connection = this.client?.connection?.snapshot?.() || {};
    const pending = this.client?.pendingQueue?.length || 0;
    const tombstones = this.client?.pendingQueue?.tombstoneStats?.() || { count: 0, oldestAgeMs: 0 };
    const maxPending = Number(this.client?.options?.health?.maxPendingCommands || this.client?.options?.maxPendingCommands || 0);
    const pendingRatio = maxPending > 0 ? pending / maxPending : 0;
    const offlineLimit = Number(this.client?.options?.maxOfflineQueueBytes || 0);
    const offlineRatio = offlineLimit > 0 ? Number(connection.offlineQueueBytes || 0) / offlineLimit : 0;
    const maxTombstones = Number(this.client?.options?.timeouts?.maxTombstones || 0);
    const tombstoneRatio = maxTombstones > 0 ? tombstones.count / maxTombstones : 0;
    const ratio = Math.max(pendingRatio, offlineRatio, tombstoneRatio);
    const status = ratio >= 1 ? 'critical' : (ratio >= 0.8 ? 'high' : (ratio >= 0.5 ? 'elevated' : 'normal'));
    return {
      status,
      pending,
      pendingRatio,
      offlineQueueLength: connection.offlineQueueLength || 0,
      offlineQueueBytes: connection.offlineQueueBytes || 0,
      offlineRatio,
      backpressure: connection.needDrain === true,
      tombstones: tombstones.count,
      oldestTombstoneAgeMs: tombstones.oldestAgeMs,
      tombstoneRatio,
    };
  }

  snapshot() {
    return {
      liveness: this.liveness(),
      readiness: this.readiness(),
      dependency: this.dependency(),
      pressure: this.pressure(),
    };
  }
}

export default RedisHealth;
