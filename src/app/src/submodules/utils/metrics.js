import { monitorEventLoopDelay, PerformanceObserver, performance } from "perf_hooks";

"use strict";// moved import for { monitorEventLoopDelay, PerformanceObserver, performance }

function createHistogram() {
  const arr = [];
  return {
    observe(v){ arr.push(v); },
    snapshot(){
      if (!arr.length) return { count:0, p50:0, p95:0, p99:0, avg:0 };
      const a = arr.slice().sort((x,y)=>x-y);
      const q = p => a[Math.min(a.length-1, Math.floor(p*(a.length-1)))];
      const sum = a.reduce((s,x)=>s+x,0);
      return { count: a.length, p50:q(0.5), p95:q(0.95), p99:q(0.99), avg: sum / a.length };
    }
  };
}
function createCounter(){ let n=0; return { inc(v=1){ n+=v; }, value(){ return n; } }; }

function createELUMonitor() {
  const h = monitorEventLoopDelay({ resolution: 10 });
  h.enable();
  return {
    stats(){ return { min: h.min / 1e6, max: h.max / 1e6, mean: h.mean / 1e6, stddev: h.stddev / 1e6, percentiles: { p50: h.percentile(50)/1e6, p95: h.percentile(95)/1e6, p99: h.percentile(99)/1e6 } }; },
    disable(){ h.disable(); }
  };
}

function create() {
  const rps = createCounter();
  const inflight = createCounter();
  const lat = createHistogram();
  const elu = createELUMonitor();
  return {
    rps, inflight, lat, elu,
    now(){ return performance.now(); },
    toJSON(){ return { rps: rps.value(), inflight: inflight.value(), latency: lat.snapshot(), elu: elu.stats() }; }
  };
}

export default { createHistogram, createCounter, createELUMonitor, create };
export  { createHistogram, createCounter, createELUMonitor, create };
