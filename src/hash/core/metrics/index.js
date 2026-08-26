'use strict';

import { hrtime } from 'node:process';
import { getCoreHashRuntime } from '../../runtime/registry.js';

const runtime = () => getCoreHashRuntime();
const normalize = (name) => String(name || '').replace(/\{.*$/, '').replace(/^hash_/, '');

export function inc(name, labels, value) {
  runtime().metrics.increment(normalize(name), labels || {}, value == null ? 1 : value);
}

export function observe(name, value, labels, buckets) {
  runtime().metrics.observe(normalize(name), value, labels || {}, buckets);
}

export function startTimer() {
  const started = hrtime.bigint();
  return () => Number(hrtime.bigint() - started) / 1e9;
}

export function snapshot() { return runtime().metrics.snapshot(); }
export function reset() { runtime().metrics.reset(); }
export function toPrometheus() { return runtime().metrics.toPrometheus(); }

const api = { inc, observe, startTimer, snapshot, reset, toPrometheus };
export default api;
