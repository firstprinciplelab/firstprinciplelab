'use strict';

import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';
import { parseDuration } from '../../internal/duration.mjs';

function request(url) {
  return new Promise((resolve) => {
    const start = performance.now();
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(url, (res) => { res.resume(); res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 400, status: res.statusCode, latency: performance.now() - start })); });
    req.on('error', (error) => resolve({ ok: false, error: error.message, latency: performance.now() - start }));
    req.setTimeout(10_000, () => req.destroy(new Error('timeout')));
  });
}
function percentile(values, p) { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] || 0; }

export async function loadTest(options = {}) {
  const url = new URL(options.url || 'http://127.0.0.1:3000/');
  const durationMs = parseDuration(options.duration, 3_000, { min: 1 });
  const connections = Math.max(1, Math.min(10_000, Number(options.connections) || 10));
  const deadline = performance.now() + durationMs;
  const results = [];
  await Promise.all(Array.from({ length: connections }, async () => {
    while (performance.now() < deadline) results.push(await request(url));
  }));
  const latencies = results.map((result) => result.latency);
  const ok = results.filter((result) => result.ok).length;
  return { schemaVersion: 1, url: url.href, durationMs, connections, requests: results.length, ok, failed: results.length - ok, requestsPerSecond: Number((results.length / (durationMs / 1000)).toFixed(2)), latencyMs: { min: Math.min(...latencies), median: percentile(latencies, 0.5), p95: percentile(latencies, 0.95), p99: percentile(latencies, 0.99), max: Math.max(...latencies) } };
}
