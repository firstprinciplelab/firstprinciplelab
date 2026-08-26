'use strict';

class BsonHealth {
  constructor(runtime) { this.runtime = runtime; }

  check() {
    const arena = this.runtime.arena.snapshot();
    const metrics = this.runtime.metrics.snapshot();
    const issues = [];
    if (arena.leasedBytes > arena.maxLeaseBytes) issues.push('leased-bytes-exceed-limit');
    if (this.runtime.closed) issues.push('runtime-closed');
    return Object.freeze({
      ok: issues.length === 0,
      status: issues.length === 0 ? 'healthy' : 'degraded',
      profile: this.runtime.profile.name,
      issues: Object.freeze(issues),
      arena,
      metrics,
      shapeCache: this.runtime.shapeCache.snapshot(),
    });
  }
}

module.exports = { BsonHealth };
