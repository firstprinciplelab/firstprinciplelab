'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DataStudioServer } from '#rawmongo/studio';

export async function main() {
    const server = new DataStudioServer({ host: '127.0.0.1', port: 0, readOnly: true, allowRemote: false, authorize: async () => true });
assert.equal(server.host, '127.0.0.1');
assert.equal(server.readOnly, true);
assert.equal(server.allowRemote, false);
print('local-data-studio', { configured: true, listenerStarted: false, address: server.address() });
await server.close();
  }

  if (isMain(import.meta.url)) await main();
