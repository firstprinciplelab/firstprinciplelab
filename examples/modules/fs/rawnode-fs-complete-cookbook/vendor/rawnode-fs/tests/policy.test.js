'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRNFS } from '../src/fs/index.js';

test('policy denies delete for non-owner', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'rnfs-policy-'));
  const fs = createRNFS({
    mounts: { local: { driver: 'local', root } },
    audit: { enabled: false },
    policies: {
      defaultEffect: 'allow',
      rules: [
        {
          effect: 'deny',
          actions: ['delete'],
          when: ({ auth, metadata }) => metadata?.ownerId && auth.userId !== metadata.ownerId,
        },
      ],
    },
  });

  await fs.write('local://local/a.txt', 'owned', { authContext: { userId: 'u1' } });
  await assert.rejects(() => fs.remove('local://local/a.txt', { authContext: { userId: 'u2' } }), /Access denied/i);
  assert.equal(await fs.exists('local://local/a.txt', { authContext: { userId: 'u1' } }), true);
  await fs.remove('local://local/a.txt', { authContext: { userId: 'u1' } });
  await fs.close();
});


