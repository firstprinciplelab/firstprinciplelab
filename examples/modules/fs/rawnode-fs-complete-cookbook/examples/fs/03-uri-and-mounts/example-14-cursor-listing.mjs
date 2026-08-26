import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: { memory: { driver: 'memory', scheme: 'memory', maxScan: 100 } } });
  try {
    for (let index = 0; index < 12; index++) await fs.write(`memory://memory/items/${String(index).padStart(2, '0')}.txt`, String(index));
    const names = [];
    let cursor = null;
    let pages = 0;
    do {
      const controller = new AbortController();
      const page = await fs.list('memory://memory/items', { limit: 5, cursor: cursor ?? 0, signal: controller.signal });
      pages++;
      names.push(...page.items.map((item) => item.name));
      cursor = page.nextCursor;
      if (names.length >= 12) controller.abort();
      if (!page.truncated) break;
    } while (cursor != null);
    assert.equal(names.length, 12);
    assert.deepEqual(names, [...names].sort());
    const top = await fs.list('memory://memory/', { limit: 10 });
    assert.equal(top.items[0].type, 'dir');
    return { ok: true, pages, items: names.length, stable: true };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
