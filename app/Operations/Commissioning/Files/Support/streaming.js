'use strict';

import { createHash } from 'node:crypto';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export function deterministicByteStream(totalBytes, chunkBytes = 256 * 1024) {
  const total = Math.max(0, Number(totalBytes || 0));
  const chunkSize = Math.max(1, Number(chunkBytes || 1));
  return Readable.from((async function* source() {
    let offset = 0;
    while (offset < total) {
      const size = Math.min(chunkSize, total - offset);
      const chunk = Buffer.allocUnsafe(size);
      for (let index = 0; index < size; index += 1) chunk[index] = (offset + index) % 251;
      offset += size;
      yield chunk;
      await new Promise((resolve) => setImmediate(resolve));
    }
  })());
}

export async function digestStream(stream) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of stream) {
    const value = Buffer.from(chunk);
    bytes += value.length;
    hash.update(value);
  }
  return { bytes, sha256: hash.digest('hex') };
}

export async function runStreamingProbe({ store, bytes, chunkBytes, maximumEventLoopP99Ms, versionId = `commissioning-${Date.now()}` }) {
  const loop = monitorEventLoopDelay({ resolution: 10 });
  loop.enable();
  const started = performance.now();
  const handle = await store.beginQuarantineWrite(versionId);
  let committed = null;
  try {
    await pipeline(deterministicByteStream(bytes, chunkBytes), handle.stream);
    committed = await store.commitQuarantine(handle);
    const observed = await digestStream(await store.openQuarantineRead(committed.quarantineKey));
    const durationMs = performance.now() - started;
    loop.disable();
    const eventLoopP99Ms = Number.isFinite(loop.percentile(99)) ? loop.percentile(99) / 1e6 : 0;
    const expectedP99Ms = Number(maximumEventLoopP99Ms || 50);
    return Object.freeze({
      status: observed.bytes === committed.bytes
        && observed.sha256 === committed.sha256
        && eventLoopP99Ms <= expectedP99Ms ? 'PASS' : 'FAIL',
      bytes: observed.bytes,
      sha256: observed.sha256,
      durationMs,
      megabytesPerSecond: durationMs > 0 ? (observed.bytes / (1024 * 1024)) / (durationMs / 1000) : 0,
      eventLoopP99Ms,
      maximumEventLoopP99Ms: expectedP99Ms,
      quarantineKey: committed.quarantineKey,
    });
  } finally {
    loop.disable();
    const key = committed?.quarantineKey || handle?.key;
    if (key) await store.deleteQuarantine(key).catch(() => {});
  }
}
