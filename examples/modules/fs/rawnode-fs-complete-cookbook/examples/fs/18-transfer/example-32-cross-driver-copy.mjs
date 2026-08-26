import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { generatedReadable } from '#cookbook/streams.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const fs = createRNFS({ audit:{ enabled:false }, mounts:{ local:{ driver:'local', root }, object:{ driver:'memory', scheme:'memory', name:'object-store-test' } } });
    try {
      const bytes = 256 * 1024;
      const source = await fs.write('local://local/archive.bin', generatedReadable(bytes, 16 * 1024), { contentLength:bytes, tags:['archive'], contentType:'application/octet-stream' });
      const sourceStat = await fs.stat('local://local/archive.bin');
      const copied = await fs.copy('local://local/archive.bin', 'memory://object/archive.bin', { metadata:{ sourceSha256:source.hashes.sha256 } });
      const verification = await fs.verify('memory://object/archive.bin', { expectedSha256:source.hashes.sha256 });
      assert.equal(verification.ok, true); assert.equal(copied.atomic, false); assert.equal(sourceStat.size, bytes);
      return { ok:true, sourceSize:sourceStat.size, sourceSha256:source.hashes.sha256, destinationVerified:true, atomic:false, liveObjectStoreValidation:'required for provider-specific copy semantics' };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
