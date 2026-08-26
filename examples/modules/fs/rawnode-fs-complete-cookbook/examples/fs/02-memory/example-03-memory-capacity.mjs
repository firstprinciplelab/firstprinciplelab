import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    mounts: { memory: { driver: 'memory', scheme: 'memory', maxBytes: 16, maxTotalBytes: 24 } },
  });
  try {
    await fs.init();
    await fs.write('memory://memory/a.txt', '0123456789');
    assert.equal(await fs.getText('memory://memory/a.txt', { maxBytes: 16 }), '0123456789');
    assert.equal(await fs.exists('memory://memory/a.txt'), true);
    const page = await fs.list('memory://memory/', { limit: 10 });
    assert.equal(page.items.length, 1);
    await assert.rejects(fs.write('memory://memory/too-large.txt', 'x'.repeat(17)), (error) => error.code === 'RNFS_TOO_LARGE');
    await fs.write('memory://memory/b.txt', 'abcdefghij');
    await assert.rejects(fs.write('memory://memory/c.txt', '12345'), (error) => error.code === 'RNFS_TOO_LARGE');
    await fs.remove('memory://memory/a.txt');
    assert.equal(await fs.exists('memory://memory/a.txt'), false);
    return { ok: true, capacityPerObject: 16, totalCapacity: 24 };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
