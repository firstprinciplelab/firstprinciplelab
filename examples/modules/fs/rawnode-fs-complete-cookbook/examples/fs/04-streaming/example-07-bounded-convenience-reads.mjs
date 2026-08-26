import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.write('memory://memory/small.txt', 'bounded text');
    const text = await fs.getText('memory://memory/small.txt', { maxBytes: 64 });
    const buffer = await fs.getBuffer('memory://memory/small.txt', { maxBytes: 64 });
    assert.equal(text, 'bounded text');
    assert.equal(buffer.toString(), 'bounded text');
    await assert.rejects(fs.getBuffer('memory://memory/small.txt', {}), /explicit positive maxBytes/i);
    await assert.rejects(fs.getText('memory://memory/small.txt', { maxBytes: 4 }), (error) => error.code === 'RNFS_TOO_LARGE');
    return { ok: true, text, explicitLimit: 64 };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
