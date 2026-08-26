import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { generatedReadable } from '#cookbook/streams.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const totalBytes = 4 * 1024 * 1024;
    const progress = [];
    const fs = createRNFS({ audit:{ enabled:false }, execution:{ defaultTimeoutMs:10_000 }, mounts:{ local:{ driver:'local', root } } });
    const before = process.memoryUsage().rss;
    const controller = new AbortController();
    try {
      const result = await fs.write('local://local/large.bin', generatedReadable(totalBytes, 64 * 1024, { signal:controller.signal, onProgress:({ emitted }) => { if (emitted % (1024 * 1024) === 0) progress.push(emitted); } }), {
        contentLength:totalBytes, timeoutMs:10_000, signal:controller.signal, maxBytes:totalBytes,
      });
      const after = process.memoryUsage().rss;
      assert.equal(result.metadata.size, totalBytes);
      assert.equal((await fs.verify('local://local/large.bin')).ok, true);
      return { ok:true, bytes:totalBytes, sha256:result.hashes.sha256, progress, rssDeltaBytes:after - before };
    } finally { await fs.close({ abortActive:true }); }
  });
}

await runMain(import.meta.url, run);
