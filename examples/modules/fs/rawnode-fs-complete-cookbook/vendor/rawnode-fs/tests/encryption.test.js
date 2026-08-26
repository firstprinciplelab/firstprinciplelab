'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createRNFS } from '../src/fs/index.js';

test('client-side AES-GCM encryption writes ciphertext and reads plaintext', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-enc-'));
  const key = crypto.randomBytes(32);
  const fs = createRNFS({
    mounts: { local: { driver: 'local', root } },
    audit: { enabled: false },
    encryption: { enabled: true },
    keyResolver: () => ({ key, keyId: 'test-key' }),
  });

  await fs.write('local://local/secret.txt', 'super secret');
  const disk = await fsp.readFile(path.join(root, 'secret.txt'), 'utf8');
  assert.notEqual(disk, 'super secret');

  const stream = await fs.read('local://local/secret.txt');
  let out = '';
  for await (const chunk of stream) out += chunk.toString();
  assert.equal(out, 'super secret');

  const meta = await fs.getMetadata('local://local/secret.txt');
  assert.equal(meta.encryption.alg, 'AES-256-GCM');
  assert.equal(meta.encryption.keyId, 'test-key');
  await fs.close();
});


