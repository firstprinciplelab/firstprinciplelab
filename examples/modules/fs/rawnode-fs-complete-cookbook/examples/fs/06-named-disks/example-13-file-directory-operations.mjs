import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory' } } });
  try {
    await fs.mkdir('memory://memory/docs');
    await fs.write('memory://memory/docs/a.txt', 'hello');
    await fs.append('memory://memory/docs/a.txt', ' world');
    assert.equal(await fs.exists('memory://memory/docs/a.txt'), true);
    assert.equal((await fs.stat('memory://memory/docs/a.txt')).size, 11);
    assert.equal((await fs.list('memory://memory/docs', { limit: 10 })).items.length, 1);
    await fs.copy('memory://memory/docs/a.txt', 'memory://memory/docs/b.txt');
    const moved = await fs.move('memory://memory/docs/b.txt', 'memory://memory/docs/c.txt');
    assert.equal(moved.copied, true);
    await fs.remove('memory://memory/docs/c.txt');
    assert.equal(await fs.getText('memory://memory/docs/a.txt', { maxBytes: 32 }), 'hello world');
    return { ok: true, operations: ['mkdir','write','append','exists','stat','list','copy','move','remove'], objectStoreNote: 'directories may be prefixes rather than POSIX directories' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
