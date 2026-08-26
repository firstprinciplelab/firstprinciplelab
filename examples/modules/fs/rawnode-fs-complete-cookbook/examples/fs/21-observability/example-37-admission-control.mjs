import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const delayed = new FaultInjectionDriver(new MemoryDriver({ maxTotalBytes:'1mb' }), { write:{ delayMs:40 } });
  const fs = createRNFS({ audit:{ enabled:false }, execution:{ maxConcurrent:1, maxQueued:1, maxInFlightBytes:8, maxQueuedBytes:8, defaultReservationBytes:1 }, mounts:{ bounded:{ driver:'memory', scheme:'memory', instance:delayed } } });
  try {
    const first = fs.write('memory://bounded/a', '12345678', { contentLength:8 });
    await new Promise((resolve) => setImmediate(resolve));
    const queued = fs.write('memory://bounded/b', '1', { contentLength:1 });
    await new Promise((resolve) => setImmediate(resolve));
    await assert.rejects(fs.write('memory://bounded/c', '1', { contentLength:1 }), (error) => error.code === 'RNFS_ADMISSION_REJECTED');
    const during = fs.executionSnapshot();
    assert.equal(during.admission.current.inFlight, 1); assert.equal(during.admission.current.queued, 1);
    await first; await queued;
    const after = fs.executionSnapshot();
    assert.equal(after.admission.current.inFlight, 0); assert.equal(after.admission.current.queued, 0);
    await fs.write('memory://bounded/recovered', 'ok', { contentLength:2 });
    return { ok:true, rejected:after.admission.stats.rejected, highWaterQueued:after.admission.stats.highWaterQueued, recovered:true, limits:after.admission.limits };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
