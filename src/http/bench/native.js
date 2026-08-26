#!/usr/bin/env node
'use strict';

import http from 'node:http';
import { once } from 'node:events';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import rawnodeHttp from '../src/index.js';

function numberArg(name, fallback) {
  const index = process.argv.indexOf(name);
  const value = index === -1 ? undefined : process.argv[index + 1];
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function stringArg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : String(process.argv[index + 1] || fallback);
}

const durationMs = Math.max(100, numberArg('--duration', Number(process.env.DURATION_MS || 2_000)));
const concurrency = Math.max(1, Math.trunc(numberArg('--concurrency', Number(process.env.CONCURRENCY || 50))));
const pipelining = Math.max(1, Math.trunc(numberArg('--pipelining', Number(process.env.PIPELINING || 1))));
const scenario = stringArg('--scenario', process.env.SCENARIO || 'hello');
const routeCount = Math.max(1, Math.trunc(numberArg('--routes', Number(process.env.ROUTES || 10_000))));
const json = process.argv.includes('--json');

const app = rawnodeHttp({ profile: 'ultra' });
function ok(_req, res) { res.type('text/plain').send('ok'); }
if (scenario === 'hello') app.get('/', ok);
else if (scenario === 'params') app.get('/users/:id', (req, res) => res.send(req.params.id));
else if (scenario === 'json') app.get('/', (_req, res) => res.json({ ok: true, framework: 'rawnode' }));
else if (scenario === 'async') app.get('/', async (_req, res) => { await Promise.resolve(); res.send('ok'); });
else if (scenario === 'middleware') {
  for (let index = 0; index < 50; index++) app.use((_req, _res, next) => next());
  app.get('/', ok);
} else if (scenario === 'many-routes') {
  for (let index = 0; index < routeCount; index++) app.get(`/r${index}`, ok);
  app.get('/target', ok);
} else throw new Error(`Unknown benchmark scenario '${scenario}'.`);

const path = scenario === 'params' ? '/users/123' : (scenario === 'many-routes' ? '/target' : '/');
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const port = server.address().port;
const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency, maxFreeSockets: concurrency });
const loop = monitorEventLoopDelay({ resolution: 10 });
loop.enable();

let completed = 0;
let failed = 0;
let bytes = 0;
let latencySum = 0;
let latencyMax = 0;
let stop = false;

function oneRequest() {
  return new Promise((resolve) => {
    const started = performance.now();
    const req = http.request({ host: '127.0.0.1', port, path, method: 'GET', agent }, (res) => {
      let size = 0;
      res.on('data', (chunk) => { size += chunk.length; });
      res.on('end', () => {
        const latency = performance.now() - started;
        if (res.statusCode === 200) completed++; else failed++;
        bytes += size;
        latencySum += latency;
        latencyMax = Math.max(latencyMax, latency);
        resolve();
      });
    });
    req.once('error', () => { failed++; resolve(); });
    req.end();
  });
}

// Warm the route, parser, agent and JIT before measuring.
await Promise.all(Array.from({ length: Math.min(concurrency, 100) }, () => oneRequest()));
completed = 0; failed = 0; bytes = 0; latencySum = 0; latencyMax = 0;
const started = performance.now();
setTimeout(() => { stop = true; }, durationMs).unref();
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (!stop) {
    for (let index = 0; index < pipelining && !stop; index++) await oneRequest();
  }
}));
const elapsedMs = performance.now() - started;
loop.disable();
agent.destroy();
await app.close({ timeoutMs: 2_000 });

const result = {
  scenario,
  durationMs: elapsedMs,
  concurrency,
  pipelining,
  completed,
  failed,
  requestsPerSecond: completed / (elapsedMs / 1_000),
  averageLatencyMs: completed ? latencySum / completed : 0,
  maxLatencyMs: latencyMax,
  responseBytes: bytes,
  eventLoopDelayMs: {
    mean: Number.isFinite(loop.mean) ? loop.mean / 1e6 : 0,
    p95: Number.isFinite(loop.percentile(95)) ? loop.percentile(95) / 1e6 : 0,
    p99: Number.isFinite(loop.percentile(99)) ? loop.percentile(99) / 1e6 : 0,
  },
  node: process.versions.node,
};

if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
else process.stdout.write([
  `RawNode native benchmark (${scenario})`,
  `${Math.round(result.requestsPerSecond).toLocaleString()} req/s`,
  `${result.averageLatencyMs.toFixed(3)} ms average latency`,
  `${result.maxLatencyMs.toFixed(3)} ms maximum latency`,
  `${result.failed} failed requests`,
  `event-loop p99 ${result.eventLoopDelayMs.p99.toFixed(3)} ms`,
  '',
].join('\n'));
