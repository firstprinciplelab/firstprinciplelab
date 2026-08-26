'use strict';

import inspector from 'node:inspector';

function post(session, method, params = {}) {
  return new Promise((resolve, reject) => session.post(method, params, (error, result) => error ? reject(error) : resolve(result)));
}

export class V8CoverageSession {
  constructor() { this.session = null; this.started = false; }

  async start() {
    if (this.started) return this;
    this.session = new inspector.Session();
    this.session.connect();
    await post(this.session, 'Profiler.enable');
    await post(this.session, 'Profiler.startPreciseCoverage', { callCount: true, detailed: true, allowTriggeredUpdates: false });
    this.started = true;
    return this;
  }

  async stop() {
    if (!this.started || !this.session) return [];
    let result = [];
    try { result = (await post(this.session, 'Profiler.takePreciseCoverage')).result || []; }
    finally {
      try { await post(this.session, 'Profiler.stopPreciseCoverage'); } catch {}
      try { await post(this.session, 'Profiler.disable'); } catch {}
      try { this.session.disconnect(); } catch {}
      this.started = false;
      this.session = null;
    }
    return result;
  }
}
