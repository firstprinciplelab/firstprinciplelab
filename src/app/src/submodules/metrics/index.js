'use strict';
// const { performance, monitorEventLoopDelay, constants, eventLoopUtilization } = require('node:perf_hooks');// moved import for { performance, monitorEventLoopDelay, constants }
// Node API compatibility: use performance.eventLoopUtilization when available

import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import { performance, monitorEventLoopDelay, constants } from "node:perf_hooks";


const getELU = (prev) => {
  if (typeof performance.eventLoopUtilization === 'function') {
    return performance.eventLoopUtilization(prev);
  }
  // Fallback shape if ELU is unavailable on this runtime
  return { idle: 0, active: 0, utilization: 0 };
};


const BUCKETS_MS = [0.5,1,2,4,8,16,32,64,128,256,512,1000,2000,5000,10000,20000];



class Metrics {
  constructor() {
    this.reset();
    this._lag = monitorEventLoopDelay({ resolution: 10 });
    this._lag.enable();
    this._eluLast = getELU();

    //this._eluLast = eventLoopUtilization();
    this._int = setInterval(() => this._tick(), 1000).unref();
  }

  attachBus(bus) {
  // Called once by HTTPServer; we never mutate the hot path.
  this._busRef = bus;
  // Let the bus know counters should be kept
  if (bus && typeof bus.enableCounters === "function") bus.enableCounters(true);
  return this;
}


  reset() {
    this.rps = 0;
    this._rpsCounter = 0;
    this.inflight = 0;
    this.bytesIn = 0;
    this.bytesOut = 0;
    this.latencyBuckets = new Uint32Array(BUCKETS_MS.length);
    this._lastTick = performance.now();
    this.elu = { idle: 0, active: 0, utilization: 0 };
    this.lag = { mean: 0, p99: 0 };
  }

  observeLatency(ms) {
    // logarithmic-ish buckets
    for (let i=0;i<BUCKETS_MS.length;i++) {
      if (ms <= BUCKETS_MS[i]) { this.latencyBuckets[i]++; return; }
    }
    this.latencyBuckets[BUCKETS_MS.length - 1]++;
  }

  startRequest() { this.inflight++; this._rpsCounter++; }
  endRequest() { if (this.inflight > 0) this.inflight--; }

  _tick() {
    const now = performance.now();
    this.rps = this._rpsCounter; // per second window
    this._rpsCounter = 0;
    const elu = getELU(this._eluLast);

    //const elu = eventLoopUtilization(this._eluLast);
    this._eluLast = elu;
    this.elu = { idle: elu.idle, active: elu.active, utilization: elu.utilization };

    const h = this._lag;

    const meanNs = (typeof h.mean === 'function' ? h.mean() : h.mean);
const mean = (meanNs || 0) / 1e6;

    //const mean = h.mean() / 1e6;
    //const p99 = h.percentile(99) / 1e6;
    const p99Ns = (typeof h.percentile === 'function' ? h.percentile(99) : 0);
const p99 = (p99Ns || 0) / 1e6;

    this.lag = { mean, p99 };
    h.reset();
    this._lastTick = now;
  }

  snapshot() {
    const events = (this._busRef && typeof this._busRef.stats === 'function')
  ? this._busRef.stats()
  : null;

if (out) out.events = events; // if you build 'out' earlier
// else if you return a literal, merge { events } in that object.

    return {
      rps: this.rps,
      inflight: this.inflight,
      bytesIn: this.bytesIn,
      bytesOut: this.bytesOut,
      latencyBuckets: Array.from(this.latencyBuckets),
      bucketsMs: BUCKETS_MS.slice(0),
      elu: this.elu,
      lag: this.lag,
      events
    };
  }

  close() {
    if (this._int) { clearInterval(this._int); this._int = null; }
    if (this._lag) { this._lag.disable(); }
  }
}

export default { Metrics, BUCKETS_MS };


export { Metrics, BUCKETS_MS };
