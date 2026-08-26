import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { keyFromLabel } from '#cookbook/key-resolver.mjs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const keys = new Map([['k1',keyFromLabel('k1')],['k2',keyFromLabel('k2')]]);
    let primary = 'k1';
    const resolver = (context = {}) => {
      const id = context.purpose === 'encrypt' ? primary : (context.encryption?.keyId || context.keyId || primary);
      const key = keys.get(id); return key ? { key, keyId:id } : null;
    };
    const fs = createRNFS({ audit:{ enabled:false }, encryption:{ enabled:true }, keyResolver:resolver, mounts:{ local:{ driver:'local', root } } });
    try {
      await fs.write('local://local/historical.txt', 'historical-k1');
      await fs.write('local://local/rotate.txt', 'rotate-me');
      assert.equal((await fs.getMetadata('local://local/rotate.txt')).encryption.keyId, 'k1');
      primary = 'k2';
      const plaintext = await fs.getText('local://local/rotate.txt', { maxBytes:64 });
      await fs.write('local://local/rotate.txt', plaintext, { overwrite:true, encrypt:true });
      assert.equal((await fs.getMetadata('local://local/rotate.txt')).encryption.keyId, 'k2');
      keys.delete('k1');
      assert.equal(await fs.getText('local://local/rotate.txt', { maxBytes:64 }), 'rotate-me');
      await assert.rejects(fs.getText('local://local/historical.txt', { maxBytes:64 }), /requires a keyResolver/i);
      return { ok:true, primary:'k2', historicalKeyRevoked:true, workflow:'read old ciphertext with historical key, write plaintext through RNFS using new primary key, verify, then revoke old key', diagnostics:{ primary:'k2', keyIds:['[redacted]'] } };
    } finally { await fs.close(); }
  });
}

await runMain(import.meta.url, run);
