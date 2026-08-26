import assert from 'node:assert/strict';
import http from 'node:http';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { HttpClient } from '#fs/http/index.js';
import { closeServer, listen } from '#cookbook/http.mjs';
import { generatedReadable } from '#cookbook/streams.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const delayed = new FaultInjectionDriver(new MemoryDriver(), { write:{ delayMs:50 } });
  const fs = createRNFS({ audit:{ enabled:false }, execution:{ maxConcurrent:1, maxQueued:1, defaultTimeoutMs:20 }, mounts:{ slow:{ driver:'memory', scheme:'memory', instance:delayed } } });
  const server = http.createServer((_req, res) => setTimeout(() => { res.writeHead(200); res.end('remote'); }, 100));
  try {
    await assert.rejects(fs.write('memory://slow/timeout.txt', 'timeout', { timeoutMs:10 }), (error) => error.code === 'RNFS_DEADLINE_EXCEEDED');
    const first = fs.write('memory://slow/first.txt', 'first', { timeoutMs:500 });
    await new Promise((resolve) => setImmediate(resolve));
    const queuedController = new AbortController();
    const queued = fs.write('memory://slow/queued.txt', 'queued', { signal:queuedController.signal, timeoutMs:500 });
    queuedController.abort(Object.assign(new Error('Cancelled before admission.'), { code:'EXAMPLE_CANCEL_QUEUED' }));
    await assert.rejects(queued, /Cancelled before admission|aborted/i);
    await first;
    const streamController = new AbortController();
    const streamInput = generatedReadable(1024 * 1024, 1024);
    streamInput.on('error', () => {});
    const streaming = fs.write('memory://slow/streaming.bin', streamInput, { signal:streamController.signal, timeoutMs:500 });
    setTimeout(() => streamController.abort(Object.assign(new Error('Cancelled during streaming.'), { code:'EXAMPLE_CANCEL_STREAM' })), 5);
    await assert.rejects(streaming, /Cancelled during streaming|aborted/i);
    const address = await listen(server);
    const remoteController = new AbortController();
    const client = new HttpClient({ network:{ mode:'compat', allowHttp:true, allowPrivateNetworks:true }, retries:0 });
    try {
      const remote = client.request({
        url: `${address.origin}/slow`,
        method: 'GET',
        signal: remoteController.signal,
      });
      setTimeout(() => remoteController.abort(Object.assign(new Error('Cancelled remote request.'), { code:'EXAMPLE_CANCEL_REMOTE' })), 5);
      await assert.rejects(remote, /cancel|abort/i);
    } finally {
      client.close();
    }
    const history = fs.executionSnapshot().history;
    return { ok:true, deliveries:[...new Set(history.map((entry) => entry.delivery))], timeoutCode:'RNFS_DEADLINE_EXCEEDED', cancelledBeforeAdmission:true, cancelledDuringStreaming:true, cancelledRemote:true };
  } finally { await closeServer(server); await fs.close({ abortActive:true }); }
}

await runMain(import.meta.url, run);
