import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { createKeyRing, keyFromLabel } from '#cookbook/key-resolver.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const ring = createKeyRing({ primary:'k1', keys:['k1'] });
    const fs = createRNFS({ audit:{ enabled:false }, encryption:{ enabled:true }, keyResolver:ring.resolver, mounts:{ local:{ driver:'local', root } } });
    try {
      await fs.write('local://local/secret.txt', 'top secret');
      const meta = await fs.getMetadata('local://local/secret.txt');
      assert.equal(meta.encryption.alg, 'AES-256-GCM'); assert.equal(meta.encryption.keyId, 'k1');
      assert.equal(await fs.getText('local://local/secret.txt', { maxBytes:64 }), 'top secret');
      const wrong = () => ({ key:keyFromLabel('wrong'), keyId:'k1' });
      await assert.rejects(fs.getText('local://local/secret.txt', { maxBytes:64, keyResolver:wrong }), /authenticate|decrypt|operation failed|Unsupported state/i);
      await assert.rejects(fs.getText('local://local/secret.txt', { maxBytes:64, keyResolver:() => null }), /requires a keyResolver/i);
      await fs.setMetadata('local://local/secret.txt', { encryption:{ ...meta.encryption, tag:'00'.repeat(16) } });
      await assert.rejects(fs.getText('local://local/secret.txt', { maxBytes:64 }), /authenticate|decrypt|operation failed|Unsupported state/i);
      return { ok:true, algorithm:meta.encryption.alg, mode:meta.encryption.mode, keyId:meta.encryption.keyId, productionKeyLocation:'higher-precedence secret resolver, never committed config' };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
