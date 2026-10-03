'use strict';

import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';

/**
 * Zero-dependency HTTP load generator for repeatable RawNode CI gates.
 * It is intentionally smaller than specialist load tools, but captures the
 * metrics needed for regression detection without adding package dependencies.
 */
export async function runLoad(options = {}) {
  const target = new URL(options.url || 'http://127.0.0.1:3000/');
  const durationMs = Math.max(100, Number(options.durationMs ?? options.duration ?? 10_000));
  const warmupMs = Math.max(0, Number(options.warmupMs ?? 1_000));
  const concurrency = Math.max(1, Number(options.concurrency ?? options.connections ?? 50));
  const pipelining = Math.max(1, Number(options.pipelining ?? 1));
  const requestTimeoutMs = Math.max(100, Number(options.requestTimeoutMs ?? 5_000));
  const sampleLimit = Math.max(1_000, Number(options.sampleLimit ?? 100_000));
  const method = String(options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  const body = options.body == null ? null : Buffer.from(options.body);
  if (body && headers['content-length'] == null && headers['Content-Length'] == null) headers['Content-Length'] = String(body.length);

  const transport = target.protocol === 'https:' ? https : http;
  const agent = new transport.Agent({
    keepAlive: true,
    maxSockets: concurrency,
    maxFreeSockets: concurrency,
    scheduling: 'lifo',
  });

  const state = {
    startedAt: performance.now(),
    measureAt: 0,
    stopAt: 0,
    completed: 0,
    errors: 0,
    timeouts: 0,
    non2xx: 0,
    bytes: 0,
    inFlight: 0,
    maxInFlight: 0,
    status: new Map(),
    samples: [],
    sampleSeen: 0,
  };
  state.measureAt = state.startedAt + warmupMs;
  state.stopAt = state.measureAt + durationMs;

  const requestOnce = () => new Promise((resolve) => {
    const started = performance.now();
    state.inFlight++;
    state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
    let measured = started >= state.measureAt;
    let settled = false;

    const finish = (kind, statusCode = 0, bytes = 0) => {
      if (settled) return;
      settled = true;
      state.inFlight--;
      if (measured) {
        const elapsed = performance.now() - started;
        if (kind === 'ok') {
          state.completed++;
          state.bytes += bytes;
          state.status.set(statusCode, (state.status.get(statusCode) || 0) + 1);
          if (statusCode < 200 || statusCode >= 300) state.non2xx++;
          recordSample(state, elapsed, sampleLimit);
        } else {
          state.errors++;
          if (kind === 'timeout') state.timeouts++;
        }
      }
      resolve();
    };

    const req = transport.request({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      path: `${target.pathname}${target.search}`,
      method,
      headers,
      agent,
      rejectUnauthorized: options.rejectUnauthorized !== false,
    }, (res) => {
      let bytes = 0;
      res.on('data', (chunk) => { bytes += chunk.length; });
      res.on('end', () => finish('ok', Number(res.statusCode || 0), bytes));
      res.on('aborted', () => finish('error'));
    });
    req.setTimeout(requestTimeoutMs, () => req.destroy(Object.assign(new Error('benchmark request timeout'), { code: 'BENCH_TIMEOUT' })));
    req.on('error', (error) => finish(error?.code === 'BENCH_TIMEOUT' ? 'timeout' : 'error'));
    if (body) req.write(body);
    req.end();
  });

  async function worker() {
    while (performance.now() < state.stopAt) {
      const batch = [];
      for (let i = 0; i < pipelining; i++) batch.push(requestOnce());
      await Promise.all(batch);
    }
  }

  try {
    await Promise.all(Array.from({ length: concurrency }, worker));
  } finally {
    agent.destroy();
  }

  const measuredMs = Math.max(1, performance.now() - state.measureAt);
  state.samples.sort((a, b) => a - b);
  return {
    url: target.toString(),
    durationMs: measuredMs,
    warmupMs,
    concurrency,
    pipelining,
    requests: state.completed,
    requestsPerSecond: state.completed / (measuredMs / 1_000),
    throughputBytesPerSecond: state.bytes / (measuredMs / 1_000),
    errors: state.errors,
    timeouts: state.timeouts,
    non2xx: state.non2xx,
    maxInFlight: state.maxInFlight,
    status: Object.fromEntries(state.status),
    latencyMs: {
      min: percentile(state.samples, 0),
      p50: percentile(state.samples, 0.50),
      p95: percentile(state.samples, 0.95),
      p99: percentile(state.samples, 0.99),
      max: percentile(state.samples, 1),
      sampled: state.samples.length,
      seen: state.sampleSeen,
    },
  };
}

function recordSample(state, value, limit) {
  state.sampleSeen++;
  if (state.samples.length < limit) {
    state.samples.push(value);
    return;
  }
  // Deterministic reservoir replacement avoids unbounded benchmark memory.
  const index = (state.sampleSeen * 2_654_435_761) >>> 0;
  const slot = index % state.sampleSeen;
  if (slot < limit) state.samples[slot] = value;
}

function percentile(values, quantile) {
  if (!values.length) return 0;
  const index = Math.min(values.length - 1, Math.max(0, Math.ceil(quantile * values.length) - 1));
  return values[index];
}

export default runLoad;
