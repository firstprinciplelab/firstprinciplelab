'use strict';
import { performance } from "perf_hooks";

// moved import for { performance }

function now() {
  if (performance && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

function hrtimeSeconds() {
  const ns = process.hrtime.bigint();
  return Number(ns) / 1e9;
}

function stopwatch() {
  let startTs = 0;
  return {
    start() { startTs = now(); },
    stop() { return (now() - startTs) / 1000; }
  };
}

async function time(fn) {
  const t0 = now();
  const res = fn();
  const value = (res && typeof res.then === 'function') ? await res : res;
  const seconds = (now() - t0) / 1000;
  return { result: value, seconds };
}

export default { now, hrtimeSeconds, stopwatch, time };
export  { now, hrtimeSeconds, stopwatch, time };


