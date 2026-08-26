import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const sourceDriver = new FaultInjectionDriver(new MemoryDriver(), { remove:{ always:true, phase:'before', code:'EXAMPLE_SOURCE_DELETE_FAILED' } });
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ source:{ driver:'memory', scheme:'memory', instance:sourceDriver }, destination:{ driver:'memory', scheme:'memory' } } });
  try {
    await fs.write('memory://source/item.txt', 'partial-move');
    let captured;
    await assert.rejects(fs.move('memory://source/item.txt', 'memory://destination/item.txt'), (error) => { captured = error; return error.code === 'RNFS_PARTIAL_COMMIT'; });
    assert.equal(captured.committed, true);
    assert.ok(['executing', 'outcomeUnknown'].includes(captured.delivery));
    assert.equal(await fs.exists('memory://source/item.txt'), true);
    assert.equal(await fs.exists('memory://destination/item.txt'), true);
    const pending = await fs.reconciliationStatus({ state:'pending' });
    assert.equal(pending.length, 1); assert.equal(pending[0].sourceDeleted, false);
    return { ok:true, state:'partiallyCommitted', error:capture(captured), reconciliation:pending[0], runtimeGap:captured.delivery === 'executing' ? 'The outer move context does not currently advance to outcomeUnknown after a nested copy commits; reconciliation remains authoritative.' : null };
  } finally { await fs.close(); }
}
function capture(error) { return { code:error.code, committed:error.committed, delivery:error.delivery, reason:error.details?.reconciliation?.reason }; }

await runMain(import.meta.url, run);
