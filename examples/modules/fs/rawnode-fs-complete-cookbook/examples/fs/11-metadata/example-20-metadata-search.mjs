import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    metadata: { driver: 'memory', maxSearchLimit: 3, maxScan: 100 },
    mounts: { memory: { driver: 'memory', scheme: 'memory' } },
  });
  try {
    for (let index = 0; index < 7; index++) {
      await fs.write(`memory://memory/tenant-a/${index}.json`, JSON.stringify({ index }), {
        contentType: 'application/json', ownerId: index % 2 ? 'u2' : 'u1', tags: ['records', index % 2 ? 'odd' : 'even'],
      }, { tenantId: 'tenant-a' });
    }
    const first = await fs.search({ tenantId: 'tenant-a', tags: ['records'], contentType: 'application/json' }, { page: true, limit: 3, projection: ['uri', 'ownerId', 'tags'] });
    assert.equal(first.items.length, 3);
    assert.equal(first.truncated, true);
    const second = await fs.search({ tenantId: 'tenant-a', ownerId: 'u1' }, { page: true, limit: 3, cursor: first.nextCursor });
    assert.ok(second.items.length <= 3);
    assert.ok(first.items.every((row) => Object.keys(row).every((key) => ['uri', 'ownerId', 'tags'].includes(key))));
    return { ok: true, firstPage: first.items.length, nextCursor: first.nextCursor, boundedLimit: 3 };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
