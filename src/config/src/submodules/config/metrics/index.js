'use strict';

// src/submodules/config/metrics/index.js


// Minimal metrics adapter. If a registry is provided, we call-through;
// otherwise, we keep lightweight local counters/histograms.
function createMetrics(registry) {
  const counters = Object.create(null);
  const histograms = Object.create(null);

  function inc(name, value) {
    if (registry && typeof registry.inc === 'function') {
      registry.inc(name, value);
      return;
    }
    if (counters[name] === undefined) { counters[name] = 0; }
    counters[name] += (typeof value === 'number' ? value : 1);
  }

  function timer(name) {
    const start = process.hrtime.bigint();
    let doneCalled = false;
    return function done() {
      if (doneCalled === true) { return; }
      doneCalled = true;
      const end = process.hrtime.bigint();
      const seconds = Number(end - start) / 1e9;
      if (registry && typeof registry.observe === 'function') {
        registry.observe(name, seconds);
        return;
      }
      if (histograms[name] === undefined) { histograms[name] = []; }
      histograms[name].push(seconds);
    };
  }

  function snapshot() {
    return {
      counters: Object.assign({}, counters),
      histograms: Object.assign({}, histograms)
    };
  }

  return { inc, timer, snapshot, registry };
}

export default { createMetrics };
export  { createMetrics };


