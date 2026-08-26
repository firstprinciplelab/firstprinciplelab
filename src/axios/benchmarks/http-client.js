#!/usr/bin/env node
'use strict';

import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { createHttpClient } from '../index.js';

const iterations = Math.max(1, Number(process.env.AXIOS_BENCH_ITERATIONS) || 2_000);
const concurrency = Math.max(1, Number(process.env.AXIOS_BENCH_CONCURRENCY) || 50);

const server = http.createServer((_req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end('{"ok":true,"runtime":"rawnode-axios"}');
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});

const { port } = server.address();
const url = `http://127.0.0.1:${port}/benchmark`;
const client = createHttpClient({
  profile: 'compat',
  cache: { enabled: false },
  retry: { enabled: false, maxAttempts: 1 },
  observability: { enabled: false, emitEvents: false, diagnosticsChannel: false },
  security: {
    allowPrivateNetworks: true,
    allowLoopback: true,
  },
});

let cursor = 0;
const started = performance.now();
try {
  await Promise.all(Array.from({ length: Math.min(iterations, concurrency) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= iterations) break;
      const response = await client.get(url);
      if (response.status !== 200 || response.data?.ok !== true) throw new Error('Unexpected benchmark response');
    }
  }));

  const durationMs = performance.now() - started;
  const result = {
    iterations,
    concurrency,
    durationMs: Number(durationMs.toFixed(3)),
    requestsPerSecond: Number((iterations / (durationMs / 1_000)).toFixed(2)),
    averageLatencyMs: Number((durationMs / iterations).toFixed(4)),
    transport: client.transports.diagnostics(),
  };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} finally {
  await client.close();
  await new Promise((resolve) => server.close(resolve));
}
