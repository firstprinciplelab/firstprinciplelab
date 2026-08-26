import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ memory:{ driver:'memory', scheme:'memory' } } });
  try {
    await fs.write('memory://memory/source.txt', 'native-copy');
    const descriptor = fs.capabilities('memory');
    assert.ok(descriptor.capabilities.includes('copy'));
    const result = await fs.copy('memory://memory/source.txt', 'memory://memory/destination.txt');
    assert.equal(result.copied, true); assert.equal(result.sourceDeleted, null); assert.equal(result.atomic, false);
    assert.equal(await fs.getText('memory://memory/destination.txt', { maxBytes:32 }), 'native-copy');
    return { ok:true, result:{ copied:result.copied, sourceDeleted:result.sourceDeleted, state:result.state, atomic:result.atomic } };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
