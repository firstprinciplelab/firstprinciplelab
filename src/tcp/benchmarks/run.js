'use strict';

import { performance } from 'node:perf_hooks';
import RawNodeServer from '../core/Server.js';
import SocketSkin from '../skins/socket/Protocol.js';
import TcpClient from '../client/index.js';

export async function runBenchmark(options = {}) {
  const iterations = Math.max(1, Number(options.iterations) || 1000);
  const concurrency = Math.max(1, Number(options.concurrency) || 16);
  const payloadBytes = Math.max(0, Number(options.payloadBytes) || 16);
  const skin = new SocketSkin({ profile: 'enterprise', clusterBroadcast: false, observability: { enabled: true }, compression: { enabled: false } });
  skin.handle('bench:echo', async (_socket, data, ack) => { await ack?.(data); });
  const server = new RawNodeServer(skin, { profile: 'enterprise', host: '127.0.0.1', port: 0, maxConnections: concurrency + 8 });
  await server.listenAsync(0, '127.0.0.1');
  const address = server.address();
  const clients = Array.from({ length: concurrency }, () => new TcpClient('127.0.0.1', address.port, { ackTimeoutMs: 30_000, maxPendingAcks: iterations + concurrency, offlineQueue: false }));
  try {
    await Promise.all(clients.map((client) => client.connectAsync()));
    const payload = 'x'.repeat(payloadBytes);
    let cursor = 0;
    const startedAt = performance.now();
    await Promise.all(clients.map(async (client) => {
      while (true) {
        const index = cursor++;
        if (index >= iterations) return;
        await client.request('bench:echo', payload);
      }
    }));
    const elapsedMs = performance.now() - startedAt;
    return {
      scenario: 'loopback-ack', iterations, concurrency, payloadBytes,
      elapsedMs: Number(elapsedMs.toFixed(3)),
      operationsPerSecond: Math.round(iterations / (elapsedMs / 1000)),
      note: 'Local loopback observation; not a cross-framework performance claim.',
    };
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()));
    await server.close({ graceful: true });
  }
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const result = await runBenchmark({ iterations: process.argv.includes('--quick') ? 100 : 1000 });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
